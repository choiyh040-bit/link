#!/usr/bin/env python3
"""GitHub 이슈로 예약한 글을 스레드에 올린다.

이슈 제목 규칙 (한국 시간 기준)
  예약 10/23 09:00 계란   → 그 시각이 지나면 게시
  예약 지금 계란          → 다음 실행 때 바로 게시
  초안 ...                → 게시하지 않음 (제목을 '예약'으로 바꾸면 승인)
  점검                    → 토큰만 확인하고 결과를 댓글로 남김
  댓글 확인               → 최근 내 글 10개에 달린 댓글(숨김 포함)을 모아 이슈 댓글로 남김

이슈 본문
  게시할 글. 붙여 넣은 이미지(첫 번째 1장)는 이미지로 올라가고 본문 글에서는 빠진다.
  '=== 첫 댓글 ===' 줄 아래 내용은 게시 직후 내 글에 댓글로 단다.
  <!-- --> 주석은 지워진다.

필요한 환경 변수: GITHUB_TOKEN, GITHUB_REPOSITORY, THREADS_ACCESS_TOKEN
"""
import base64
import datetime as dt
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

THREADS = "https://graph.threads.net/v1.0"
GITHUB = "https://api.github.com"
KST = dt.timezone(dt.timedelta(hours=9))
MAX_PER_RUN = 3          # 한 번에 너무 많이 올라가 스팸으로 보이지 않게
MIN_GAP = dt.timedelta(hours=2)   # 시간 예약 글끼리 최소 간격 (붙여 올리면 앞 글이 묻힌다). '예약 지금'은 예외
MORNING_GAP = dt.timedelta(hours=1)   # 아침 출근길 피크(6~9시)는 1시간 간격 (2026-11-09 사용자: 07:00·08:00)


def min_gap(now):
    return MORNING_GAP if 6 <= now.hour < 9 else MIN_GAP
MAX_CHARS = 500          # 스레드 글자 수 제한
REPLY_MARK = "=== 첫 댓글 ==="

REPO = os.environ.get("GITHUB_REPOSITORY", "")
GH_TOKEN = os.environ.get("GITHUB_TOKEN", "")
TH_TOKEN = os.environ.get("THREADS_ACCESS_TOKEN", "")


class PostError(Exception):
    pass


def http(method, url, data=None, headers=None, raw=False):
    body = None
    headers = dict(headers or {})
    if data is not None:
        if isinstance(data, (bytes, bytearray)):
            body = data
        elif headers.get("Content-Type") == "application/json":
            body = json.dumps(data).encode()
        else:
            body = urllib.parse.urlencode(data).encode()
            headers.setdefault("Content-Type", "application/x-www-form-urlencoded")
    req = urllib.request.Request(url, data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            content = r.read()
            return content if raw else json.loads(content or b"{}")
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")[:500]
        # 토큰이 오류 메시지에 섞여 나가지 않게
        if TH_TOKEN:
            detail = detail.replace(TH_TOKEN, "***")
        raise PostError(f"{method} {url.split('?')[0]} → HTTP {e.code}: {detail}")


# ---------- GitHub ----------
def gh(method, path, data=None):
    return http(method, GITHUB + path, data, {
        "Authorization": f"Bearer {GH_TOKEN}",
        "Accept": "application/vnd.github+json",
        "Content-Type": "application/json",
        "User-Agent": "today-sale-bot",
    })


def comment(number, text):
    gh("POST", f"/repos/{REPO}/issues/{number}/comments", {"body": text})


def download(url):
    """이슈에 붙인 이미지를 받는다. 서명된 저장소 주소로 넘어가면 인증 헤더 없이 받는다."""
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k):
            return None

    opener = urllib.request.build_opener(NoRedirect)
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {GH_TOKEN}", "User-Agent": "today-sale-bot"})
    try:
        with opener.open(req, timeout=60) as r:
            return r.read(), r.headers.get("Content-Type", "")
    except urllib.error.HTTPError as e:
        if e.code in (301, 302, 303, 307, 308) and e.headers.get("Location"):
            with urllib.request.urlopen(urllib.request.Request(e.headers["Location"], headers={"User-Agent": "today-sale-bot"}), timeout=60) as r:
                return r.read(), r.headers.get("Content-Type", "")
        raise PostError(f"이미지를 받지 못했어요 (HTTP {e.code}).")


def store_image(number, data, ctype):
    """이미지를 저장소 images/ 에 올리고 누구나 열 수 있는 주소를 돌려준다."""
    ext = "png" if "png" in ctype else "jpg" if ("jpeg" in ctype or "jpg" in ctype) else None
    if not ext:
        raise PostError(f"PNG나 JPG 이미지만 올릴 수 있어요 (받은 형식: {ctype or '알 수 없음'}).")
    path = f"images/{dt.datetime.now(KST):%Y%m%d}-issue{number}.{ext}"
    res = gh("PUT", f"/repos/{REPO}/contents/{path}", {
        "message": f"Add image for post #{number}",
        "content": base64.b64encode(data).decode(),
    })
    sha = res["commit"]["sha"]
    return f"https://raw.githubusercontent.com/{REPO}/{sha}/{path}"


# ---------- Threads ----------
def th(method, path, data=None):
    data = dict(data or {})
    data["access_token"] = TH_TOKEN
    if method == "GET":
        return http("GET", f"{THREADS}{path}?{urllib.parse.urlencode(data)}")
    return http("POST", f"{THREADS}{path}", data)


def wait_ready(container_id):
    for _ in range(20):
        try:
            st = th("GET", f"/{container_id}", {"fields": "status,error_message"})
        except (TimeoutError, urllib.error.URLError):
            # 상태 확인은 읽기만 하므로 응답이 늦으면 다시 물어본다 (2026-11-21 시간 초과로 실패)
            time.sleep(5)
            continue
        if st.get("status") == "FINISHED":
            return
        if st.get("status") in ("ERROR", "EXPIRED"):
            raise PostError(f"스레드가 게시물을 준비하지 못했어요: {st.get('error_message') or st.get('status')}")
        time.sleep(5)
    raise PostError("스레드 게시 준비가 100초 안에 끝나지 않았어요.")


def publish(user_id, fields):
    try:
        cid = th("POST", f"/{user_id}/threads", fields)["id"]
    except PostError:
        if "topic_tag" not in fields:
            raise
        # 주제 태그를 거절하면 태그 없이 다시 올린다 (글 속 ＃태그는 그대로 보임)
        cid = th("POST", f"/{user_id}/threads", {k: v for k, v in fields.items() if k != "topic_tag"})["id"]
    wait_ready(cid)
    for attempt in range(3):
        try:
            return th("POST", f"/{user_id}/threads_publish", {"creation_id": cid})["id"]
        except PostError as e:
            # 'Media Not Found'(4279009): 만든 직후 아직 안 잡힐 때가 있다. 잠깐 쉬고 다시 (2026-11-12·17 두 번 발생)
            if "4279009" not in str(e) or attempt == 2:
                raise
            time.sleep(15)


# ---------- 이슈 해석 ----------
def due_time(title, now):
    """제목에서 게시 시각을 읽는다. 게시 대상이 아니면 None."""
    t = title.strip()
    if not t.startswith("예약"):
        return None
    if re.match(r"^예약\s+(지금|바로)", t):
        return now
    m = re.match(r"^예약\s+(\d{1,2})[/.\-](\d{1,2})\s+(\d{1,2}):(\d{2})", t)
    if not m:
        raise PostError("제목 형식을 읽지 못했어요. 예: `예약 10/23 09:00 계란` 또는 `예약 지금 계란`")
    mo, d, h, mi = map(int, m.groups())
    when = dt.datetime(now.year, mo, d, h, mi, tzinfo=KST)
    if when - now > dt.timedelta(days=200):   # 12/31에 1/2 예약 같은 경우
        when = when.replace(year=now.year - 1)
    elif now - when > dt.timedelta(days=200):
        when = when.replace(year=now.year + 1)
    return when


IMG_MD = re.compile(r"!\[[^\]]*\]\((https?://[^)\s]+)\)")
IMG_TAG = re.compile(r"<img[^>]*?src=\"(https?://[^\"]+)\"[^>]*>", re.I)


def parse_body(body):
    body = (body or "").replace("\r\n", "\n")
    body = re.sub(r"<!--.*?-->", "", body, flags=re.S)
    # 이슈를 만들 때 자동으로 붙는 서명 줄은 게시하지 않는다 (2026-12-03 글에 그대로 올라감)
    body = re.sub(r"\n*-{3,}\s*\n+_?Generated (by|with) \[Claude Code\]\([^)]*\)_?\s*", "\n", body)
    main, _, reply = body.partition(REPLY_MARK)
    images = [m.group(1) for m in IMG_MD.finditer(main)] + [m.group(1) for m in IMG_TAG.finditer(main)]
    text = IMG_TAG.sub("", IMG_MD.sub("", main))
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return text, images, reply.strip()


MAX_CAROUSEL = 20


def public_url(number, url, idx):
    """Meta가 읽을 수 있는 이미지 주소. 저장소 밖 이미지는 받아서 images/ 에 올린다."""
    if url.startswith(f"https://raw.githubusercontent.com/{REPO}/"):
        return url
    data, ctype = download(url)
    stored = store_image(f"{number}-{idx}", data, ctype)
    time.sleep(3)
    return stored


MAX_LINKS = 5   # 스레드 글 하나에 서로 다른 링크 5개까지 (2026-12-05 레인부츠 12개 댓글이 거절됨)


def count_links(text):
    return len(set(re.findall(r"https?://\S+", text)))


def split_reply(reply):
    """빈 줄 단위 문단을 500자·링크 5개 안쪽 덩어리로 묶는다."""
    chunks, cur = [], ""
    for para in [p.strip() for p in reply.split("\n\n") if p.strip()]:
        if len(para) > MAX_CHARS:
            raise PostError(f"댓글 문단 하나가 {len(para)}자예요. {MAX_CHARS}자 안으로 줄여 주세요.")
        cand = f"{cur}\n\n{para}" if cur else para
        if cur and (len(cand) > MAX_CHARS or count_links(cand) > MAX_LINKS):
            chunks.append(cur)
            cand = para
        cur = cand
    if cur:
        chunks.append(cur)
    return chunks


TAG_RE = re.compile(r"#([^\s#.&@,!?]{1,50})")


def tag_text(text):
    """스레드는 글 속 첫 해시태그 하나만 주제 태그로 바꾸고 '#'을 지운다 ('#광고'가 '광고'만 남음, 2026-10-28).
    그래서 '#광고'는 전각 '＃광고'로 바꿔 글자로 보이게 하고, 광고가 아닌 첫 태그는 글에서 빼서 topic_tag로 단다.
    작동하지 않는 태그를 늘어놓지 않는다 (2026-10-28 사용자 결정)."""
    tags = [t for t in TAG_RE.findall(text) if not t.isdigit()]
    topic = next((t for t in tags if t != "광고"), "")
    text = TAG_RE.sub(lambda m: "＃광고" if m.group(1) == "광고" else ("" if not m.group(1).isdigit() else m.group(0)), text)
    return re.sub(r"[ \t]+$", "", text, flags=re.M), topic


def handle(issue, user_id):
    number = issue["number"]
    text, images, reply = parse_body(issue.get("body"))
    if not text:
        raise PostError("본문에 게시할 글이 없어요.")
    if len(text) > MAX_CHARS:
        raise PostError(f"글이 {len(text)}자예요. 스레드는 {MAX_CHARS}자까지라 줄여 주세요.")
    text, topic = tag_text(text)
    extra = {"topic_tag": topic} if topic else {}
    urls = [public_url(number, u, i) for i, u in enumerate(images[:MAX_CAROUSEL], 1)]
    if len(urls) >= 2:   # 여러 장이면 넘겨 보기(캐러셀)
        children = []
        for u in urls:
            cid = th("POST", f"/{user_id}/threads", {"media_type": "IMAGE", "image_url": u, "is_carousel_item": "true"})["id"]
            wait_ready(cid)
            children.append(cid)
        media_id = publish(user_id, {"media_type": "CAROUSEL", "children": ",".join(children), "text": text, **extra})
    elif urls:
        media_id = publish(user_id, {"media_type": "IMAGE", "image_url": urls[0], "text": text, **extra})
    else:
        media_id = publish(user_id, {"media_type": "TEXT", "text": text, **extra})
    link = th("GET", f"/{media_id}", {"fields": "permalink"}).get("permalink", "")
    note = ""
    if reply:
        try:
            parent = media_id
            chunks = split_reply(reply)
            for chunk in chunks:   # 500자가 넘으면 댓글에 댓글로 이어 단다
                parent = publish(user_id, {"media_type": "TEXT", "text": chunk, "reply_to_id": parent})
            note = f"\n- 링크 댓글도 달았어요 ({len(chunks)}개)."
        except PostError as e:
            note = f"\n- ⚠️ 본문은 올라갔지만 링크 댓글은 실패했어요. 링크가 없는 글이 되니 직접 댓글을 달아 주세요: {e}"
    comment(number, f"✅ 스레드에 올렸어요: {link or media_id}{note}\n\n---\n_오늘의 할인 자동 게시_")
    gh("PATCH", f"/repos/{REPO}/issues/{number}", {"state": "closed", "state_reason": "completed"})


def last_auto_post_time():
    """자동 게시(이 프로그램)가 마지막으로 올린 시각. 사용자가 손으로 올린 글은 간격 계산에서 뺀다 (2026-11-09 사용자).
    봇이 이슈에 남긴 '✅ 스레드에 올렸어요' 댓글 시각으로 본다. 못 읽으면 None."""
    try:
        cs = gh("GET", f"/repos/{REPO}/issues/comments?sort=created&direction=desc&per_page=50")
    except Exception as e:
        print("자동 게시 기록을 못 읽었어요:", e)
        return None
    for c in cs:
        if (c.get("body") or "").startswith("✅ 스레드에 올렸어요"):
            return dt.datetime.strptime(c["created_at"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc).astimezone(KST)
    return None


def last_post_time(user_id):
    """내 계정의 가장 최근 게시 시각 (못 읽으면 None)."""
    try:
        data = th("GET", f"/{user_id}/threads", {"fields": "timestamp", "limit": "1"}).get("data") or []
    except PostError as e:
        print("최근 게시 시각을 못 읽었어요:", e)
        return None
    if not data or not data[0].get("timestamp"):
        return None
    return dt.datetime.strptime(data[0]["timestamp"], "%Y-%m-%dT%H:%M:%S%z").astimezone(KST)


def resolve_share(url):
    """threads.com/share/... 공유 주소를 실제 글 주소의 /post/코드로 바꾼다. 못 하면 None."""
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=20) as r:
            final, html = r.geturl(), r.read(200000).decode("utf-8", "ignore")
    except Exception as e:
        print("공유 주소를 못 열었어요:", url, e)
        return None
    m = re.search(r"/post/([A-Za-z0-9_-]+)", final) or re.search(r"/post/([A-Za-z0-9_-]+)", html)
    return m.group(1) if m else None


def reply_report(me, body=""):
    """최근 글 댓글을 모은다. 숨김 여부도 표시 (2026-11-02 사용자: 댓글 수는 있는데 안 보임).
    본문에 글 주소(share 주소 포함)가 있으면 그 글만, 내 댓글(광고 링크 댓글)까지 숨김 상태와 함께 보여 준다 (2026-11-18)."""
    codes = re.findall(r"/post/([A-Za-z0-9_-]+)", body or "")
    shares = re.findall(r"https://www\.threads\.(?:com|net)/share/[A-Za-z0-9_/-]+", body or "")
    unresolved = []
    for u in shares:
        c = resolve_share(u)
        (codes.append(c) if c else unresolved.append(u))
    posts = th("GET", f"/{me['id']}/threads", {"fields": "id,text,timestamp,permalink", "limit": 50 if codes else 10}).get("data", [])
    if codes:
        posts = [p for p in posts if any(c in (p.get("permalink") or "") for c in codes)]
    lines = [f"- 공유 주소를 글로 못 바꿨어요: {u}" for u in unresolved]
    if codes and not posts:
        lines.append(f"- 최근 글 50개에서 {', '.join(codes)} 글을 못 찾았어요.")
    for p in posts:
        first = (p.get("text") or "(이미지만)").strip().split("\n")[0][:40]
        try:
            conv = th("GET", f"/{p['id']}/conversation",
                      {"fields": "id,text,username,timestamp,hide_status", "reverse": "false"}).get("data", [])
        except PostError as e:
            lines.append(f"- {first} → 댓글을 못 읽었어요: {str(e)[:120]}")
            continue
        show = conv if codes else [c for c in conv if c.get("username") != me.get("username")]
        mine = sum(1 for c in conv if c.get("username") == me.get("username"))
        lines.append(f"\n**{first}** ({p.get('timestamp', '')[:16]}) {p.get('permalink', '')}  — 전체 댓글 {len(conv)}개 (내 댓글 {mine}개)")
        if not show:
            lines.append("- 다른 사람 댓글 없음")
        for c in show:
            hidden = c.get("hide_status") not in (None, "NOT_HUSHED", "UNHUSHED")
            mark = f" [{c.get('hide_status')}]" if hidden else ""
            who = "(내 댓글) " if c.get("username") == me.get("username") else ""
            lines.append(f"- {who}@{c.get('username')}{mark}: {(c.get('text') or '').strip()[:200]}")
    return "\n".join(lines) or "최근 글이 없어요."


def stats_report(me, limit=20):
    """최근 글의 조회·좋아요·댓글·리포스트 표 (2026-11-06 사용자 요청, 토큰에 threads_manage_insights 권한 필요).
    댓글 수에는 내가 단 광고 문구 댓글도 들어간다."""
    posts = th("GET", f"/{me['id']}/threads",
               {"fields": "id,text,timestamp,permalink", "limit": limit}).get("data", [])
    rows = ["| 올린 시간 | 첫 줄 | 조회 | 좋아요 | 댓글 | 리포스트 |", "|---|---|---|---|---|---|"]
    for p in posts:
        first = (p.get("text") or "(이미지만)").strip().split("\n")[0][:30].replace("|", "/")
        try:
            t = dt.datetime.strptime(p.get("timestamp", ""), "%Y-%m-%dT%H:%M:%S%z").astimezone(KST).strftime("%m/%d %H:%M")
        except ValueError:
            t = p.get("timestamp", "")[:16]
        try:
            data = th("GET", f"/{p['id']}/insights", {"metric": "views,likes,replies,reposts"}).get("data", [])
        except PostError as e:
            if "permission" in str(e).lower() or "(#10)" in str(e):
                raise PostError("토큰에 조회수 권한(threads_manage_insights)이 없어요. docs/threads-setup.md 3단계에서 권한을 추가하고 토큰을 다시 받아 주세요.")
            rows.append(f"| {t} | [{first}]({p.get('permalink', '')}) | 못 읽음 | | | |")
            continue
        v = {}
        for d in data:
            vals = d.get("values") or [d.get("total_value") or {}]
            v[d.get("name")] = vals[0].get("value", "") if vals else ""
        rows.append(f"| {t} | [{first}]({p.get('permalink', '')}) | {v.get('views', '')} | {v.get('likes', '')} "
                    f"| {v.get('replies', '')} | {v.get('reposts', '')} |")
    return "\n".join(rows) if posts else "최근 글이 없어요."


def reply_to_post(issue, me):
    """제목 `댓글 달기 <스레드 글 주소>` — 이미 올린 내 글에 본문(글+이미지 1장)을 댓글로 단다 (2026-11-08 사용자 요청)."""
    m = re.search(r"/post/([A-Za-z0-9_-]+)", issue["title"]) or re.search(r"/post/([A-Za-z0-9_-]+)", issue.get("body") or "")
    if not m:
        raise PostError("제목에 댓글 달 글 주소(threads.com/@.../post/...)를 넣어 주세요.")
    code = m.group(1)
    posts = th("GET", f"/{me['id']}/threads", {"fields": "id,permalink", "limit": 50}).get("data", [])
    target = next((p for p in posts if code in (p.get("permalink") or "")), None)
    if not target:
        raise PostError(f"최근 글 50개에서 {code} 글을 못 찾았어요.")
    text, images, _ = parse_body(re.sub(r"https://www\.threads\.com/\S+", "", issue.get("body") or ""))
    text, _ = tag_text(text)
    fields = {"reply_to_id": target["id"], "text": text}
    urls = [public_url(issue["number"], u, i) for i, u in enumerate(images[:MAX_CAROUSEL], 1)]
    if len(urls) >= 2:   # 여러 장이면 넘겨 보기 댓글 (2026-11-18 사용자: 3컷툰을 댓글로)
        children = []
        for u in urls:
            cid = th("POST", f"/{me['id']}/threads", {"media_type": "IMAGE", "image_url": u, "is_carousel_item": "true"})["id"]
            wait_ready(cid)
            children.append(cid)
        fields.update({"media_type": "CAROUSEL", "children": ",".join(children)})
    elif urls:
        fields.update({"media_type": "IMAGE", "image_url": urls[0]})
    else:
        fields["media_type"] = "TEXT"
    rid = publish(me["id"], fields)
    return th("GET", f"/{rid}", {"fields": "permalink"}).get("permalink", "")


def main():
    if not (REPO and GH_TOKEN):
        sys.exit("GITHUB_TOKEN / GITHUB_REPOSITORY가 없어요.")
    now = dt.datetime.now(KST)
    issues = [i for i in gh("GET", f"/repos/{REPO}/issues?state=open&per_page=100&direction=asc")
              if "pull_request" not in i]

    checks = [i for i in issues if i["title"].strip().startswith("점검")]
    replies = [i for i in issues if i["title"].strip().startswith("댓글 확인")]
    stats = [i for i in issues if i["title"].strip().startswith("조회 확인")]
    addreplies = [i for i in issues if i["title"].strip().startswith("댓글 달기")]
    queue = []
    for i in issues:
        try:
            when = due_time(i["title"], now)
        except PostError as e:
            gh("PATCH", f"/repos/{REPO}/issues/{i['number']}", {"title": "실패 " + i["title"]})
            comment(i["number"], f"❌ {e}\n\n제목을 고친 뒤 맨 앞을 `예약`으로 바꾸면 다시 시도해요.")
            continue
        if when and when <= now:
            queue.append(i)

    if not (checks or queue or replies or stats or addreplies):
        print("올릴 예약 글이 없어요.")
        return
    if not TH_TOKEN:
        for i in checks + replies + stats + addreplies + queue[:1]:
            comment(i["number"], "❌ 저장소에 `THREADS_ACCESS_TOKEN` 비밀값이 없어요. docs/threads-setup.md 5단계를 해 주세요.")
        sys.exit("THREADS_ACCESS_TOKEN이 없어요.")

    try:
        me = th("GET", "/me", {"fields": "id,username"})
    except PostError as e:
        for i in checks + queue[:1]:
            comment(i["number"], f"❌ 스레드 토큰이 올바르지 않거나 만료됐어요. docs/threads-setup.md에서 토큰을 다시 받아 주세요.\n\n```\n{e}\n```")
        sys.exit(str(e))

    for i in checks:
        comment(i["number"], f"✅ 토큰 정상: @{me.get('username')} 계정에 올릴 수 있어요.")
        gh("PATCH", f"/repos/{REPO}/issues/{i['number']}", {"state": "closed", "state_reason": "completed"})

    for i in replies:
        try:
            comment(i["number"], "💬 최근 글 댓글 모음\n" + reply_report(me, i.get("body") or ""))
        except PostError as e:
            comment(i["number"], f"❌ 댓글을 읽지 못했어요.\n\n```\n{e}\n```")
        gh("PATCH", f"/repos/{REPO}/issues/{i['number']}", {"state": "closed", "state_reason": "completed"})

    for i in stats:
        m = re.search(r"(\d+)", i["title"])
        n = min(int(m.group(1)), 50) if m else 20
        try:
            comment(i["number"], f"📊 최근 글 {n}개 반응 (댓글 수에는 내 광고 문구 댓글도 포함)\n\n" + stats_report(me, n))
        except PostError as e:
            comment(i["number"], f"❌ 조회수를 읽지 못했어요.\n\n```\n{e}\n```")
        gh("PATCH", f"/repos/{REPO}/issues/{i['number']}", {"state": "closed", "state_reason": "completed"})

    for i in addreplies:
        try:
            link = reply_to_post(i, me)
            comment(i["number"], f"✅ 댓글을 달았어요: {link}")
            gh("PATCH", f"/repos/{REPO}/issues/{i['number']}", {"state": "closed", "state_reason": "completed"})
        except PostError as e:
            gh("PATCH", f"/repos/{REPO}/issues/{i['number']}", {"title": "실패 " + i["title"]})
            comment(i["number"], f"❌ 댓글을 못 달았어요.\n\n```\n{e}\n```")

    last = last_auto_post_time()   # 손으로 올린 글은 무시 (2026-11-09 사용자)
    for i in queue[:MAX_PER_RUN]:
        immediate = bool(re.match(r"^예약\s+(지금|바로)", i["title"].strip()))
        if not immediate and last and now - last < min_gap(now):
            print(f"#{i['number']} 미룸: 마지막 게시 {last:%H:%M}, {min_gap(now)} 간격 지키는 중")
            continue
        print(f"#{i['number']} 게시: {i['title']}")
        try:
            handle(i, me["id"])
            last = dt.datetime.now(KST)
        except PostError as e:
            gh("PATCH", f"/repos/{REPO}/issues/{i['number']}", {"title": "실패 " + i["title"]})
            comment(i["number"], f"❌ 올리지 못했어요.\n\n```\n{e}\n```\n고친 뒤 제목 맨 앞의 `실패`를 지우면 다시 시도해요.")
    if len(queue) > MAX_PER_RUN:
        print(f"나머지 {len(queue) - MAX_PER_RUN}개는 다음 실행 때 올려요.")


if __name__ == "__main__":
    main()
