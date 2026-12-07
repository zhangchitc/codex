# /// script
# requires-python = ">=3.11"
# dependencies = ["opencc-python-reimplemented", "pypinyin"]
# ///
"""用剪映导出的字幕（SRT）和口播稿生成文字稿草稿：以字幕为准，口播稿补标点、分段、核对写法。

两边逐字对齐后：
- 一致的部分，用口播稿的写法和标点（术语大小写、数字写法都以稿子为准）
- 只差在同音字、繁简、大小写的，算语音识别听错，用口播稿
- 其余以字幕为准：临场多说的话保留（字幕的断句处补逗号），没说的话去掉；语气词（嗯、呃）去掉
草稿之后还要通读一遍：给字幕里多出来的话理顺标点，改错字。核对清单列出每处「稿子写的 → 实际说的」，方便对照。
每段开头的 [分:秒] 是这段在视频里开始的时间，取自字幕。

用法：
  uv run tools/transcript.py <字幕.srt> <script.md> <草稿.md>
草稿旁边会生成 <草稿>.review.txt 核对清单。
"""
import argparse
import difflib
import re
import unicodedata

from opencc import OpenCC
from pypinyin import lazy_pinyin

FILLERS = set('嗯呃额啊哦唉诶')   # 只由这些字组成的片段是语气词，去掉
CUE = '⁣'                    # 字幕之间的分隔，落在保留下来的字幕文字里就换成逗号
STOPS = '。？！'
t2s = OpenCC('t2s').convert


def norm_char(c):
    """参与比对的字：汉字、字母、数字，统一成半角小写；乘号算作「乘」；标点和空格返回空串。"""
    c = unicodedata.normalize('NFKC', c).lower()
    if c in '*×':
        return '乘'
    return c if re.fullmatch(r'[㐀-鿿0-9a-z]', c) else ''


def script_paragraphs(path):
    """口播稿「脚本正文」里的段落，去掉小节标题、分隔线、代码块和 Markdown 记号。"""
    text = open(path, encoding='utf-8').read()
    m = re.search(r'^## 脚本正文\s*$(.*?)(?=^## |\Z)', text, re.M | re.S)
    if not m:
        raise SystemExit(f'{path} 里没有「## 脚本正文」')
    paras, cur, fence = [], [], False
    for line in m.group(1).splitlines():
        if line.startswith('```'):
            fence = not fence
            continue
        if fence or line.startswith('#') or line.strip() == '---':
            continue
        if not line.strip():
            if cur:
                paras.append(''.join(cur))
                cur = []
            continue
        line = re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', line)
        cur.append(re.sub(r'\*\*|`', '', line.strip()))
    if cur:
        paras.append(''.join(cur))
    return paras


def read_srt(path):
    """SRT 的每条字幕：(开始秒数, 结束秒数, 文字)，按开始时间排好。
    剪映导出时后来补加的字幕排在文件最后，序号和时间对不上，所以不能按文件顺序读。"""
    cues = []
    stamp = r'(\d+):(\d+):(\d+)[,.](\d+)'
    for block in re.split(r'\n\s*\n', open(path, encoding='utf-8-sig').read().strip()):
        m = re.search(stamp + r'\s*-->\s*' + stamp, block)
        if not m:
            continue
        g = [int(x) for x in m.groups()]
        start = g[0] * 3600 + g[1] * 60 + g[2] + g[3] / 1000
        end = g[4] * 3600 + g[5] * 60 + g[6] + g[7] / 1000
        text = ' '.join(block[m.end():].strip().splitlines())
        cues.append((start, end, t2s(text)))
    return sorted(cues)


def cue_chars(cues):
    """字幕拆成逐字序列：(原文, 每个参与比对的字在原文里的位置, 每个字的时间)。字幕内按字数均分时间。"""
    raw, pos, times = [], [], []
    for start, end, text in cues:
        text = text.strip()
        for k, c in enumerate(text):
            if norm_char(c):
                pos.append(len(raw))
                times.append(start + (end - start) * k / max(1, len(text)))
            raw.append(c)
        raw.append(CUE)
    return ''.join(raw), pos, times


def same_sound(a, b):
    py = lambda s: ''.join(lazy_pinyin(s)).lower()
    return py(a) == py(b)


def mmss(t):
    return f'{int(t // 60)}:{int(t % 60):02d}'


def spoken(text):
    """保留下来的字幕文字：字幕之间补逗号，去掉语气词。"""
    text = re.sub(f'[{"".join(FILLERS)}]', '', text)
    text = re.sub(rf'\s*{CUE}\s*', '，', text.strip(CUE + ' '))
    return re.sub(r'，+', '，', text).strip('，')


class Builder:
    """按段落拼文字稿。每个字后面的标点先挂着，下一个字来了再落下，这样删掉一句时标点也能跟着调整。"""

    def __init__(self, n):
        self.paras = [[] for _ in range(n)]
        self.start: list[float | None] = [None] * n
        self.pending = ''      # 上一个字后面还没落下的标点
        self.where = 0         # 它属于哪一段

    def flush(self):
        if self.pending:
            self.paras[self.where].append(self.pending)
            self.pending = ''

    def put(self, pi, text, tail='', t=None):
        if pi != self.where:
            self.flush()
        elif self.pending and text:
            self.flush()
        self.paras[pi].append(text)
        self.where = pi
        self.pending = tail
        if t is not None and self.start[pi] is None:
            self.start[pi] = t

    def drop(self, pi, tail):
        """这句没说：不出字；它后面如果是句号，就把前面挂着的逗号升成句号。"""
        if any(c in STOPS for c in tail) and pi == self.where:
            stop = next(c for c in tail if c in STOPS)
            self.pending = stop if not self.pending or self.pending[-1] in '，、；：' else self.pending
        elif pi != self.where:
            self.flush()
            self.where = pi

    def lines(self):
        self.flush()
        out = []
        for pi, parts in enumerate(self.paras):
            text = ''.join(parts).strip('，、 ')
            if text:
                t = self.start[pi]
                out.append(f'[{mmss(t) if t is not None else "?"}] {text}')
        return out


def draft(paras, cues):
    raw, apos, atimes = cue_chars(cues)
    a = [norm_char(raw[p]) for p in apos]
    s, sloc = [], []                       # 口播稿逐字，以及每个字在 (第几段, 段内位置)
    for pi, p in enumerate(paras):
        for k, c in enumerate(p):
            if norm_char(c):
                s.append(norm_char(c))
                sloc.append((pi, k))

    def tail(i):
        pi, k = sloc[i]
        p, k = paras[pi], k + 1
        j = k
        while j < len(p) and not norm_char(p[j]):
            j += 1
        return p[k:j]

    def lead(i):
        """段首的标点（比如前引号）。"""
        pi, k = sloc[i]
        return paras[pi][:k] if i == 0 or sloc[i - 1][0] != pi else ''

    said = lambda j1, j2: raw[apos[j1]:apos[j2 - 1] + 1] if j2 > j1 else ''
    b = Builder(len(paras))
    review = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, s, a, autojunk=False).get_opcodes():
        wrote = ''.join(paras[sloc[i][0]][sloc[i][1]] for i in range(i1, i2))
        heard = spoken(said(j1, j2))
        if op == 'equal' or (op == 'replace' and (same_sound(wrote, ''.join(a[j1:j2])) or not heard)):
            for k in range(i2 - i1):
                i = i1 + k
                j = j1 + min(k, j2 - j1 - 1)
                b.put(sloc[i][0], lead(i) + paras[sloc[i][0]][sloc[i][1]], tail(i), atimes[j])
            continue
        if op == 'insert':
            if not heard:
                continue
            pi = sloc[i1][0] if i1 < len(s) else len(paras) - 1
            b.put(pi, heard, '', atimes[j1])
        elif op == 'replace':
            b.put(sloc[i1][0], lead(i1) + heard, tail(i2 - 1), atimes[j1])
        else:
            b.drop(sloc[i1][0], tail(i2 - 1))
        ctx = ''.join(s[max(0, i1 - 8):i1])
        review.append(f'{mmss(atimes[min(j1, len(atimes) - 1)])}  …{ctx}【{wrote or "—"} → {heard or "—"}】')
    return b.lines(), review, len(s), len(a)


def main():
    ap = argparse.ArgumentParser(description=(__doc__ or '').split('\n\n')[0])
    ap.add_argument('srt')
    ap.add_argument('script')
    ap.add_argument('out')
    args = ap.parse_args()

    lines, review, ns, na = draft(script_paragraphs(args.script), read_srt(args.srt))
    with open(args.out, 'w', encoding='utf-8') as f:
        f.write('\n\n'.join(lines) + '\n')
    with open(args.out + '.review.txt', 'w', encoding='utf-8') as f:
        f.write('\n'.join(review) + '\n')
    print(f'口播稿 {ns} 字，字幕 {na} 字，{len(lines)} 段，和稿子不同 {len(review)} 处 → {args.out}')


if __name__ == '__main__':
    main()
