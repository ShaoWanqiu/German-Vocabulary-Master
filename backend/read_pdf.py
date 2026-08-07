import re
import pdfplumber
import pandas as pd


# ============================================================
# 配置
# ============================================================

PDF_PATH = "./asset/德语专八词汇大全2020版.pdf"
OUTPUT_CSV = "german_vocab.csv"

# 从第几页开始读取
# 注意：这里是 Python 的 0-based index
START_PAGE = 2


# ============================================================
# 词性定义
# ============================================================

# 普通词性
#
# 这些词性后面通常可以直接判断为一个新的词条
normal_word_classes = [
    "Vt.",
    "Vi.",
    "Vr.",
    "V.",
    "VI.",
    "V1.",
    "Vz.",
    "Vz",
    "Adj.",
    "Adv.",
    "Präp.",
    "Präpf.",
    "Prip.",
    "Prip",
    "Konj.",
    "Pron.",
    "Num.",
]

normal_classes_pattern = "|".join(
    re.escape(wc)
    for wc in normal_word_classes
)


# ============================================================
# 工具函数
# ============================================================

def is_chinese(text):
    """
    判断字符串中是否包含中文字符。
    """
    return bool(
        re.search(r"[\u4e00-\u9fff]", text)
    )


def extract_meaning(text):
    """
    提取词条的基本释义。

    遇到以下 section 后面的内容不属于 meaning：
        【例句】
        【搭配】
        【变位】
        【联想】
    """

    text = re.split(r"【例句】", text)[0]
    text = re.split(r"【搭配】", text)[0]
    text = re.split(r"【变位】", text)[0]
    text = re.split(r"【联想】", text)[0]

    return text.strip()


def format_examples(text):
    """
    格式化例句。

    PDF 中有时候会出现：

        German sentence
        Chinese translation

    将两行保留在一起。
    """

    if not text:
        return ""

    lines = [
        line.strip()
        for line in text.split("\n")
        if line.strip()
    ]

    result = []

    i = 0

    while i < len(lines):

        current = lines[i]

        # 德语行
        if not is_chinese(current):

            result.append(current)

            # 下一行是中文翻译
            if (
                i + 1 < len(lines)
                and is_chinese(lines[i + 1])
            ):
                result.append(lines[i + 1])
                i += 2
                continue

        else:
            result.append(current)

        i += 1

    return "\n".join(result)


# ============================================================
# 判断一个 der / die / das 是否真的属于词性
# ============================================================

def is_article_word_class(line):
    """
    判断：

        der
        die
        das

    是否真的属于“名词词性”。

    正确情况，例如：

        Abend der, -e
        Abzug der, -e
        Ahnung die, -en
        Akustik die 声学
        Abwasser das, ...

    错误情况，例如：

        von der Band abweichen
        von der Wahrheit abweichen
        mit der Arbeit beginnen

    关键逻辑：

    der/die/das 后面必须紧接：
        ,
        (
        中文

    而不能只是普通德语单词。
    """

    pattern = re.compile(
        r"^[a-zA-ZÄÖÜäöüß/\-]+\s+"
        r"(?:der|die|das)"
        r"(?=\s*(?:,|\(|[\u4e00-\u9fff]))"
    )

    return bool(pattern.match(line))


# ============================================================
# 判断一行是不是新的词条
# ============================================================

def is_entry_start(line):
    """
    判断当前行是否应该被认为是一个新的词条。

    例如：

        ab/weichen Vi. ...
        ab/weisen Vt. ...
        abwesend Adj. ...
        Abend der, -e
        Ahnung die, -en

    是新词条。

    而：

        von der Wahrheit abweichen
        von der Route abweichen

    不是新词条。
    """

    # --------------------------------------------------------
    # 1. 普通词性
    # --------------------------------------------------------

    normal_pattern = re.compile(
        rf"^[a-zA-ZÄÖÜäöüß/\-]+\s+"
        rf"(?:{normal_classes_pattern})"
        rf"(?:\s|$)"
    )

    if normal_pattern.match(line):
        return True

    # --------------------------------------------------------
    # 2. der / die / das
    # --------------------------------------------------------

    if is_article_word_class(line):
        return True

    return False


# ============================================================
# 解析词条第一行
# ============================================================

def parse_entry_header(first_line):
    """
    从词条第一行提取：

        word
        pos
        rest

    例如：

        ab/weichen Vi. 偏离；与„„不同；分歧

    得到：

        word = ab/weichen
        pos = Vi.
        rest = 偏离；与„„不同；分歧
    """

    # --------------------------------------------------------
    # 普通词性
    # --------------------------------------------------------

    m = re.match(
        rf"^([a-zA-ZÄÖÜäöüß/\-]+)\s+"
        rf"({normal_classes_pattern})"
        rf"\s*(.*)$",
        first_line
    )

    if m:
        return (
            m.group(1),
            m.group(2),
            m.group(3)
        )

    # --------------------------------------------------------
    # der / die / das
    # --------------------------------------------------------

    m = re.match(
        r"^([a-zA-ZÄÖÜäöüß/\-]+)\s+"
        r"(der|die|das)"
        r"\s*(.*)$",
        first_line
    )

    if m:

        # 再次确认它确实是一个词条
        if is_article_word_class(first_line):

            return (
                m.group(1),
                m.group(2),
                m.group(3)
            )

    return None


# ============================================================
# 1. 读取 PDF
# ============================================================

print("=" * 60)
print("正在读取 PDF...")
print("=" * 60)

all_text = []

with pdfplumber.open(PDF_PATH) as pdf:

    print(f"PDF 总页数: {len(pdf.pages)}")
    print(f"开始读取第 {START_PAGE + 1} 页...")

    for i, page in enumerate(pdf.pages[START_PAGE:], start=START_PAGE):

        try:
            page_text = page.extract_text()

        except Exception as e:

            print(
                f"⚠️ 第 {i + 1} 页读取失败: {e}"
            )
            continue

        if page_text:

            all_text.append(page_text)

        # 每 20 页显示一次进度
        if (i - START_PAGE + 1) % 20 == 0:

            print(
                f"已读取 {i - START_PAGE + 1} 页..."
            )


text = "\n".join(all_text)

# ------------------------------------------------------------
# 清理 PDF 文本
# ------------------------------------------------------------

text = text.replace("\u00a0", " ")

# 连续空行压缩
text = re.sub(
    r"\n{3,}",
    "\n\n",
    text
)

print(
    f"读取完成，共 {len(text):,} 个字符"
)


# ============================================================
# 2. 按词条切分
# ============================================================

print()
print("=" * 60)
print("正在识别词条...")
print("=" * 60)

lines = text.split("\n")

entries = []
buffer = []

for line in lines:

    line = line.strip()

    if not line:
        continue

    # --------------------------------------------------------
    # 判断是不是新的词条
    # --------------------------------------------------------

    if is_entry_start(line):

        # 如果之前已经有 buffer
        # 说明前面的词条结束了
        if buffer:

            entries.append(
                "\n".join(buffer)
            )

            buffer = []

    # 当前行加入当前词条
    buffer.append(line)


# 最后一个词条
if buffer:

    entries.append(
        "\n".join(buffer)
    )


print(
    f"切分出的词条总数: {len(entries)}"
)


# ============================================================
# 3. 解析每一个词条
# ============================================================

print()
print("=" * 60)
print("正在解析词条...")
print("=" * 60)

rows = []
skipped_entries = []

for index, entry in enumerate(entries):

    entry_lines = entry.split("\n")

    if not entry_lines:
        continue

    first = entry_lines[0].strip()

    # --------------------------------------------------------
    # 解析词条第一行
    # --------------------------------------------------------

    parsed = parse_entry_header(first)

    if parsed is None:

        skipped_entries.append(first)

        continue

    word, pos, rest = parsed

    # --------------------------------------------------------
    # 基本释义
    # --------------------------------------------------------

    meaning = extract_meaning(rest)

    pos_meaning = (
        f"{pos} {meaning}"
    ).strip()

    # --------------------------------------------------------
    # 例句
    # --------------------------------------------------------

    example = ""

    m_ex = re.search(
        r"【例句】"
        r"(.*?)"
        r"(?=【搭配】|【变位】|【联想】|$)",
        entry,
        re.S
    )

    if m_ex:

        example = format_examples(
            m_ex.group(1)
        )

    # --------------------------------------------------------
    # 搭配
    # --------------------------------------------------------

    collocation = ""

    m_co = re.search(
        r"【搭配】"
        r"(.*?)"
        r"(?=【变位】|【联想】|$)",
        entry,
        re.S
    )

    if m_co:

        collocation = (
            m_co.group(1)
            .strip()
        )

    # --------------------------------------------------------
    # 变位
    # --------------------------------------------------------

    conjugation = ""

    m_cj = re.search(
        r"【变位】"
        r"(.*?)"
        r"(?=【联想】|$)",
        entry,
        re.S
    )

    if m_cj:

        conjugation = (
            m_cj.group(1)
            .strip()
        )

    # --------------------------------------------------------
    # 联想
    # --------------------------------------------------------

    association = ""

    m_as = re.search(
        r"【联想】"
        r"(.*)",
        entry,
        re.S
    )

    if m_as:

        association = (
            m_as.group(1)
            .strip()
        )

    # --------------------------------------------------------
    # 保存
    # --------------------------------------------------------

    rows.append({
        "word": word,
        "pos_meaning": pos_meaning,
        "example": example,
        "collocation": collocation,
        "conjugation": conjugation,
        "association": association
    })

    # 显示进度
    if (index + 1) % 500 == 0:

        print(
            f"已解析 {index + 1} / "
            f"{len(entries)} 个词条..."
        )


# ============================================================
# 4. 创建 DataFrame
# ============================================================

df = pd.DataFrame(
    rows,
    columns=[
        "word",
        "pos_meaning",
        "example",
        "collocation",
        "conjugation",
        "association"
    ]
)


# ============================================================
# 5. 清理 DataFrame
# ============================================================

# 去掉前后空格
for column in df.columns:

    df[column] = (
        df[column]
        .fillna("")
        .astype(str)
        .str.strip()
    )


# ------------------------------------------------------------
# 删除完全重复的词条
# ------------------------------------------------------------

df = df.drop_duplicates(
    subset=[
        "word",
        "pos_meaning",
        "example",
        "collocation",
        "conjugation",
        "association"
    ]
)


# ============================================================
# 6. 导出 CSV
# ============================================================

df.to_csv(
    OUTPUT_CSV,
    index=False,
    encoding="utf-8-sig"
)


# ============================================================
# 7. 输出统计信息
# ============================================================

print()
print("=" * 60)
print("数据解析完成 ✔")
print("=" * 60)

print(
    f"成功导出至: {OUTPUT_CSV}"
)

print(
    f"有效词条数: {len(df)}"
)

print(
    f"被跳过片段数: {len(skipped_entries)}"
)


# ============================================================
# 8. 显示前几个词条
# ============================================================

print()
print("=" * 60)
print("前 10 个词条预览")
print("=" * 60)

print(
    df.head(10).to_string(
        index=False
    )
)


# ============================================================
# 9. 显示被过滤的片段
# ============================================================

if skipped_entries:

    print()
    print("=" * 60)
    print(
        f"ℹ️ 共有 {len(skipped_entries)} "
        f"个片段无法识别为词条"
    )
    print("=" * 60)

    # 最多显示 50 个
    for item in skipped_entries[:50]:

        print(
            f"👉 {repr(item)}"
        )

    if len(skipped_entries) > 50:

        print(
            f"... 还有 "
            f"{len(skipped_entries) - 50} 个未显示"
        )


# ============================================================
# 10. 专门检查 der / die / das 问题
# ============================================================

print()
print("=" * 60)
print("检查 der / die / das 相关词条")
print("=" * 60)

article_df = df[
    df["pos_meaning"].str.match(
        r"^(der|die|das)\b",
        case=False,
        na=False
    )
]

print(
    f"识别出的名词词条: "
    f"{len(article_df)}"
)

print()

print(
    article_df[
        [
            "word",
            "pos_meaning",
            "collocation"
        ]
    ]
    .head(20)
    .to_string(index=False)
)


print()
print("=" * 60)
print("全部完成 ✔")
print("=" * 60)
