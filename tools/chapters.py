# /// script
# requires-python = ">=3.11"
# dependencies = ["opencv-python-headless>=4.9", "numpy"]
# ///
"""从成片推算每个 tab 在视频里的起始时间，输出可以直接粘进 assets/episodes.js 的 chapters。

视频画面就是 deck 的录屏（局部放大 + 字幕 + 人像小窗），所以逐秒抽帧，
用 SIFT 特征 + RANSAC 和每个 tab 的截图比对，再按「开场 → tab1 → … → tabN」做单调分段
（deck 的 tab 顺序就是口播顺序）。

用法：
  uv run tools/chapters.py <成片.mp4> <tab 截图目录> [deck.html]
tab 截图目录里放 tab-1.png … tab-N.png（1440×1080，截图 URL 带 ?rec，见 README）。
"""
import argparse
import glob
import html
import json
import os
import re
import subprocess
import sys
import tempfile

import cv2
import numpy as np

TOPBAR = 78      # 截图顶部的 tab 栏每页都一样，裁掉免得干扰匹配
INTRO = 40       # 不在 deck 上的每帧固定分：所有 tab 的内点数都低于它，就判为在放别的画面
LEAVE = 200      # 从某一页切到别的画面的代价，压掉转场时一两秒的低分
MIN_OFF = 15     # 离开 deck 超过这么多秒才单独成一章


def load_refs(tabs_dir):
    numbered = {}
    for p in glob.glob(os.path.join(tabs_dir, 'tab-*.png')):
        m = re.search(r'tab-(\d+)\.png$', p)
        if m:
            numbered[int(m.group(1))] = p
    paths = [numbered[k] for k in sorted(numbered)]
    sift = cv2.SIFT_create(nfeatures=6000)
    refs = []
    for p in paths:
        img = cv2.imread(p, cv2.IMREAD_GRAYSCALE)[TOPBAR:]
        kp, des = sift.detectAndCompute(img, None)
        m = cv2.FlannBasedMatcher(dict(algorithm=1, trees=5), dict(checks=40))
        m.add([des])
        m.train()
        refs.append((kp, m))
    return refs


def score_frame(img, refs, sift):
    kp, des = sift.detectAndCompute(img, None)
    row = []
    for rkp, m in refs:
        if des is None or len(kp) < 10:
            row.append(0)
            continue
        good = [a for a, b in (p for p in m.knnMatch(des, k=2) if len(p) == 2) if a.distance < 0.7 * b.distance]
        if len(good) < 8:
            row.append(0)
            continue
        src = np.array([kp[g.queryIdx].pt for g in good], dtype=np.float32).reshape(-1, 1, 2)
        dst = np.array([rkp[g.trainIdx].pt for g in good], dtype=np.float32).reshape(-1, 1, 2)
        _, mask = cv2.findHomography(src, dst, cv2.RANSAC, 6.0)
        row.append(int(mask.sum()) if mask is not None else 0)
    return row


def segment(scores):
    """把逐帧分数切成段。状态 (k, on) = 正在放第 k 个 tab；(k, off) = 放完第 k 个 tab 后切到了别的画面
    （k=0 即开场）。tab 只能按顺序前进，离开 deck 要付 LEAVE 的代价，免得转场时一两秒的低分被当成离开。
    返回 [(k, on, 起始秒, 结束秒), …]。"""
    F, N = len(scores), len(scores[0])
    neg = float('-inf')
    on = [[neg] * (N + 1) for _ in range(F)]
    off = [[neg] * (N + 1) for _ in range(F)]
    back_on = [[(0, False)] * (N + 1) for _ in range(F)]
    back_off = [[(0, False)] * (N + 1) for _ in range(F)]
    off[0][0], on[0][1] = INTRO, scores[0][0]
    for f in range(1, F):
        for k in range(N + 1):
            if k:
                cands = [(on[f - 1][k], (k, True)), (off[f - 1][k], (k, False)), (off[f - 1][k - 1], (k - 1, False))]
                if k > 1:
                    cands.append((on[f - 1][k - 1], (k - 1, True)))
                best, prev = max(cands, key=lambda c: c[0])
                on[f][k], back_on[f][k] = best + scores[f][k - 1], prev
            cands = [(off[f - 1][k], (k, False))]
            if k:
                cands.append((on[f - 1][k] - LEAVE, (k, True)))
            best, prev = max(cands, key=lambda c: c[0])
            off[f][k], back_off[f][k] = best + INTRO, prev
    state = (N, True) if on[F - 1][N] >= off[F - 1][N] else (N, False)
    path: list[tuple[int, bool]] = [state]
    for f in range(F - 1, 0, -1):
        k, is_on = path[-1]
        path.append((back_on if is_on else back_off)[f][k])
    path.reverse()
    segments = []
    for f, s in enumerate(path):
        if segments and tuple(segments[-1][:2]) == s:
            segments[-1][3] = f + 1
        else:
            segments.append([s[0], s[1], f, f + 1])
    return [tuple(s) for s in segments]


def slide_titles(deck):
    """每一页 slide 顶部的大标题（新 deck 是 h1，老 deck 是 .head），而不是 tab 按钮上的短名字。"""
    if not deck:
        return {}
    src = open(deck, encoding='utf-8').read()
    slides = re.split(r'<section[^>]*class="[^"]*\bslide\b[^"]*"', src)[1:]
    heading = re.compile(r'<h1[^>]*>(.*?)</h1>|<(?:div|h2)[^>]*class="head"[^>]*>(.*?)</(?:div|h2)>', re.S)
    titles = {}
    for i, block in enumerate(slides):
        m = heading.search(block)
        if m:
            text = re.sub(r'<[^>]+>', '', m.group(1) or m.group(2))
            text = re.sub(r'\\\((.*?)\\\)', lambda f: f.group(1).replace('{', '').replace('}', ''), text)  # 去掉 KaTeX 的 \( \)
            titles[i + 1] = html.unescape(re.sub(r'\s+', ' ', text)).strip()
    return titles


def compute_scores(video, tabs_dir):
    refs = load_refs(tabs_dir)
    sift = cv2.SIFT_create(nfeatures=1500)
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(['ffmpeg', '-v', 'error', '-i', video, '-vf', 'fps=1,scale=-2:540', '-q:v', '3',
                        os.path.join(tmp, 'f%05d.jpg')], check=True)
        frames = sorted(glob.glob(os.path.join(tmp, '*.jpg')))
        scores = []
        for i, fp in enumerate(frames):
            scores.append(score_frame(cv2.imread(fp, cv2.IMREAD_GRAYSCALE), refs, sift))
            if i % 60 == 0:
                print(f'{i // 60} 分钟…', file=sys.stderr)
    return scores


def main():
    ap = argparse.ArgumentParser(description=(__doc__ or '').split('\n\n')[0])
    ap.add_argument('video')
    ap.add_argument('tabs_dir')
    ap.add_argument('deck', nargs='?')
    ap.add_argument('--scores', help='逐帧匹配分数的缓存文件；已存在就直接读，调分段参数时不用重跑匹配')
    args = ap.parse_args()
    titles = slide_titles(args.deck)
    if args.scores and os.path.exists(args.scores):
        scores = json.load(open(args.scores))
    else:
        scores = compute_scores(args.video, args.tabs_dir)
        if args.scores:
            json.dump(scores, open(args.scores, 'w'))

    # 短于 MIN_OFF 的离开 deck 并回前一段；开场不足 3 秒就不单列
    segments = []
    for seg in segment(scores):
        k, is_on, a, b = seg
        if segments and not is_on and k and b - a < MIN_OFF:
            segments[-1] = segments[-1][:3] + (b,)
        elif segments and segments[-1][:2] == (k, is_on):
            segments[-1] = segments[-1][:3] + (b,)
        else:
            segments.append(seg)

    print('chapters: [')
    seen = set()
    first = True
    for k, is_on, a, b in segments:
        if not is_on and k == 0:
            if b > 3:
                print(f"  {{ t: {a}, title: '开场' }},")
                first = False
            continue
        if not is_on:
            print(f"  {{ t: {a}, title: '?' }},  // {a}–{b}s 不在 deck 上，按口播补标题")
            continue
        # 每段里逐帧最佳匹配和所属 tab 一致的比例，低于 80% 的段要人工看一眼
        agree = sum(1 for f in range(a, b) if max(range(len(scores[f])), key=lambda j: scores[f][j]) == k - 1)
        notes = []
        if agree < 0.8 * (b - a):
            notes.append(f'只有 {agree}/{b - a} 帧一致，检查一下')
        if k in seen:
            notes.append('回到这一页')
        seen.add(k)
        t = 0 if first else a
        first = False
        title = titles.get(k, f'Tab {k}').replace("'", "\\'")
        print(f"  {{ t: {t}, tab: {k}, title: '{title}' }},{'  // ' + '；'.join(notes) if notes else ''}")
    print('],')


if __name__ == '__main__':
    main()
