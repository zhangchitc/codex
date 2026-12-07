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
import glob
import html
import os
import re
import subprocess
import sys
import tempfile

import cv2
import numpy as np

TOPBAR = 78      # 截图顶部的 tab 栏每页都一样，裁掉免得干扰匹配
INTRO = 40       # 开场每帧的固定分：所有 tab 的内点数都低于它，就判为不在 deck 上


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
    """状态 0 = 开场，1..N = tab；每帧只能保持或前进一格。返回每个状态的起始秒。"""
    F, N = len(scores), len(scores[0])
    score = lambda f, k: INTRO if k == 0 else scores[f][k - 1]
    neg = float('-inf')
    dp = [[neg] * (N + 1) for _ in range(F)]
    back = [[0] * (N + 1) for _ in range(F)]
    dp[0][0], dp[0][1] = score(0, 0), score(0, 1)
    for f in range(1, F):
        for k in range(N + 1):
            stay, step = dp[f - 1][k], dp[f - 1][k - 1] if k else neg
            dp[f][k], back[f][k] = (stay, k) if stay >= step else (step, k - 1)
            dp[f][k] += score(f, k)
    states = [N]
    for f in range(F - 1, 0, -1):
        states.append(back[f][states[-1]])
    starts = {}
    for f, k in enumerate(reversed(states)):
        starts.setdefault(k, f)
    return starts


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
            titles[i + 1] = html.unescape(re.sub(r'\s+', ' ', text)).strip()
    return titles


def main():
    video, tabs_dir = sys.argv[1], sys.argv[2]
    titles = slide_titles(sys.argv[3] if len(sys.argv) > 3 else None)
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
    starts = segment(scores)

    # 每段里逐帧最佳匹配和所属 tab 一致的比例，低于 80% 的段要人工看一眼
    print('chapters: [')
    for k in sorted(starts):
        a, b = starts[k], starts.get(k + 1, len(scores))
        if k == 0:
            print(f"  {{ t: {a}, title: '开场' }},")
            continue
        agree = sum(1 for f in range(a, b) if max(range(len(refs)), key=lambda j: scores[f][j]) == k - 1)
        flag = '' if agree >= 0.8 * (b - a) else f'  // 只有 {agree}/{b - a} 帧一致，检查一下'
        print(f"  {{ t: {a}, tab: {k}, title: '{titles.get(k, f'Tab {k}')}' }},{flag}")
    print('],')


if __name__ == '__main__':
    main()
