"""Finds where an uploader says the video itself was made with AI.

YouTube's own "altered or synthetic content" disclosure is not returned by the API, so this
reads the title, tags and description instead. Videos *about* AI must not match: a line counts
only if it says the content was made with AI, or carries a label such as #AI드라마.
"""

import re

AI = r"(?:(?<![a-z])a\.?i\.?(?![a-z])|인공지능|人工知能)"
THING = (r"(?:영상|동영상|콘텐츠|컨텐츠|이미지|그림|사진|삽화|일러스트|드라마|애니|장면|인물|캐릭터|사연|이야기|스토리|음성|목소리|"
         r"내레이션|나레이션|더빙|음악|노래|창작|작품|화면|연출)")

# Whole sentences that disclose AI use.
SENTENCE = [re.compile(p, re.I) for p in (
    # "본 영상은 AI를 활용해 제작", "AI로 만든 창작 사연", "인물과 장면은 AI로 재현"
    rf"{THING}[^.\n]{{0,60}}{AI}[^.\n]{{0,30}}(?:제작|생성|재현|만든|만들어진|만들었|합성|활용한|활용하여|활용해|사용하여 |이용해 )",
    rf"{AI}\s*(?:기술|도구|툴|프로그램)?\s*(?:로|으로|을|를)?\s*(?:활용|사용|이용)?\s*(?:한|하여|해|해서)?\s*(?:직접 )?(?:제작|생성|재현|만든|만들어진|만들었|창작|연출)[^.\n]{{0,30}}(?:{THING}|되었|됐|했습니다|하였|합니다|됨|$)",
    rf"{AI}[^.\n]{{0,15}}(?:활용한|사용한|이용한)\s*(?:\S+ )?{THING}",
    rf"{AI}\s*(?:생성|창작|합성|제작)\s*{THING}",
    rf"{AI}\s*(?:음성|보이스|목소리|성우|더빙|내레이션|나레이션|tts)[^.\n]{{0,25}}(?:사용|활용|제작|입니다|포함|도움)",
    rf"(?:made|created|generated|produced|animated|visuali[sz]ed|reconstructed|recreated)\s+(?:\w+\s+){{0,3}}?(?:with|by|using|through)\s+(?:\w+\s+){{0,4}}?{AI}",
    rf"{AI}[- ](?:generated|assisted|created|made)\s+(?:\w+\s+){{0,2}}?(?:video|image|visual|content|animation|art|footage|voice|narration|music|character|scene|story|short|film|material|imagery|illustration|recreation)",
    rf"(?:video|content|visuals?|images?|scenes?|footage|animation|voice|narration|characters?)\b[^.\n]{{0,40}}\b(?:is|are|was|were|be|been)\s+(?:\w+\s+){{0,3}}?{AI}[- ]?(?:generated|created|made|assisted)",
    rf"fan-?made {AI}|{AI} (?:\w+ )?concept\b|(?:altered or synthetic|synthetic or altered) content",
    rf"{AI}[^。\n]{{0,15}}(?:生成|作成|制作|使用し|用いて|活用し|による解説)[^。\n]{{0,25}}(?:動画|映像|画像|イラスト|音声|コンテンツ|作品|ナレーション|フィクション|しています)",
    rf"{AI}\s*(?:音声|ナレーション|画像|映像)(?:です|を使用|を使って)",
    rf"(?:動画|映像|画像|イラスト|音声|ナレーション)[^。\n]{{0,25}}{AI}(?:で|を|による|により)[^。\n]{{0,12}}(?:生成|作成|制作|使用|作られ)",
    rf"{AI}\s*(?:이미지|음성|영상|기술)(?:와|과|·|,)?\s*(?:{THING})?(?:이|가|을|를)?\s*(?:사용|활용)(?:되|하|했)",
    rf"{AI}의? 기술을 활용(?:하|했)|{AI} 사용을 표시|{AI}\s*(?:숏|단편 ?|창작 ?)?(?:드라마|영상|애니메이션|단막극)(?:입니다|이며)",
    rf"(?:보컬|노래|음성|목소리|영상|이미지|vocals?|visuals?)\s*[:：]\s*{AI}(?!\w)",
)]

# Labels in hashtags and tags. Matched against one whole label at a time, spaces removed.
LABEL = re.compile(
    r"(?:시니어|한국|감동|숏|쇼츠)?(?:ai|인공지능)(?:생성|제작|창작|활용)?(?:드라마|숏드라마|단편드라마|단막극|단편|영상|쇼츠|숏츠|애니|애니메이션|영화|단편영화|가상인물|"
    r"사연|동화|썰툰|만화|그림|이미지|콘텐츠|컨텐츠|커버|뮤직비디오|가수|립싱크|앵커|아나운서|성우|음성|목소리)"
    r"|(?:funny|surreal|cute)?ai-?(?:generated|made|created)?(?:videos?|shorts?|art|animations?|animated|drama|films?|movies?|shortfilm|storys?|stories|cat|cats|parody|"
    r"cover|music|musicvideo|content|comedy|generated|generatedvideo|videoedit|創作|動画|アニメ|イラスト|생성)"
    r"|(?:madewith|generatedby|createdwith|madeby)ai", re.I)

NOT = re.compile(
    rf"학습|무단|금지|활용법|사용법|활용하는 ?(?:법|방법)|강의|만드는 ?(?:법|방법)|無断|禁止|\b(?:no|not|without|never|zero|non)\W+(?:\w+\W+){{0,3}}{AI}|{AI}[- ]free|"
    r"사용하지 ?않|공유|커뮤니티|단톡|誤情報|誤った|ディープフェイク|deepfake|없이|아닙니다|使用して(?:い)?(?:ませ|な)", re.I)
TUTORIAL = re.compile(r"how to|tutorial|guide|course|사용법|활용법|만드는 ?(?:법|방법)|강의|총정리|가이드|使い方|解説", re.I)


def ai_label(title, tags, description):
    """The uploader's own wording (max 60 chars) that says AI made this, or None."""
    # Sentences are read from the description only: titles like "I made a game with AI" are topics.
    for line in re.split(r"\n|。|[.!]\s| · |[※|☆]", re.sub(r"https?://\S+|#\S+", " ", description)):
        if re.search(AI, line, re.I) or "synthetic" in line.lower():
            if NOT.search(line):
                continue
            for p in SENTENCE:
                m = p.search(line)
                if m:
                    return re.sub(r"\s+", " ", m.group(0)).strip()[:60]
    if TUTORIAL.search(title):
        return None
    hashtags = re.findall(r"#([^\s#]+)", title + " " + description)
    for label in [*hashtags, *tags]:
        if LABEL.fullmatch(re.sub(r"[\s_#]+", "", label)):
            return "#" + re.sub(r"[\s#]+", "", label)
    if {"ai", "animation"} <= {x.lower() for x in hashtags}:
        return "#ai #animation"
    return None
