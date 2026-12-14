// 턱시도 코숏 3컷툰 초안: SVG로 그리고 Playwright로 PNG 저장
// 손글씨 글꼴(SDUnicefSunny.ttf)은 재배포 금지라 저장소에 없음. 같은 폴더에 두고 실행.
const { chromium } = require('playwright');
const fs = require('fs');
const FONT = 'file:///home/user/link/assets/fonts/';
const OUT = process.argv[2] || '.';

const INK = '#1d1d1f', WHITE = '#ffffff', PINK = '#ffb3c1', NOSE = '#f48aa0';

// 앉은 고양이. eyes: 'sleep' | 'wide' | 'sparkle'
function cat(cx, cy, s, eyes, opts = {}) {
  const g = [];
  g.push(`<g transform="translate(${cx},${cy}) scale(${s})">`);
  // 꼬리
  g.push(`<path d="M120 150 C210 140 220 40 170 20" stroke="${INK}" stroke-width="34" fill="none" stroke-linecap="round"/>`);
  // 몸
  g.push(`<ellipse cx="0" cy="110" rx="150" ry="125" fill="${INK}"/>`);
  // 가슴 흰 털(턱시도)
  g.push(`<path d="M-70 20 Q0 120 70 20 Q75 150 0 205 Q-75 150 -70 20Z" fill="${WHITE}"/>`);
  // 앞발
  if (opts.rightPawUp) {
    // 오른쪽 앞발은 들어 올렸으니 바닥엔 왼발만
    g.push(`<ellipse cx="-55" cy="222" rx="42" ry="26" fill="${WHITE}"/>`);
    g.push(`<path d="M-62 212v18M-48 212v18" stroke="#d9d9de" stroke-width="3"/>`);
    g.push(`<path d="M95 70 Q170 -20 230 -140" stroke="${INK}" stroke-width="44" stroke-linecap="round" fill="none"/>`);
    g.push(`<ellipse cx="236" cy="-152" rx="36" ry="28" fill="${WHITE}" transform="rotate(-50 236 -152)"/>`);
  } else {
    g.push(`<ellipse cx="-55" cy="222" rx="42" ry="26" fill="${WHITE}"/><ellipse cx="55" cy="222" rx="42" ry="26" fill="${WHITE}"/>`);
    g.push(`<path d="M-62 212v18M-48 212v18M48 212v18M62 212v18" stroke="#d9d9de" stroke-width="3"/>`);
  }
  // 귀
  g.push(`<path d="M-125 -95 L-110 -230 L-25 -150Z" fill="${INK}"/><path d="M125 -95 L110 -230 L25 -150Z" fill="${INK}"/>`);
  g.push(`<path d="M-108 -118 L-102 -195 L-50 -148Z" fill="${PINK}"/><path d="M108 -118 L102 -195 L50 -148Z" fill="${PINK}"/>`);
  if (opts.earsDown) { /* 기본 귀 그대로 */ }
  // 머리 (넓적하고 둥근 얼굴)
  g.push(`<ellipse cx="0" cy="-55" rx="178" ry="145" fill="${INK}"/>`);
  // 턱시도: 코 아래 흰 주둥이 + 턱
  g.push(`<ellipse cx="0" cy="12" rx="78" ry="52" fill="${WHITE}"/>`);
  // 볼 (크고 부드럽게)
  g.push(`<ellipse cx="-112" cy="0" rx="40" ry="24" fill="#f4a7b4" opacity=".85"/><ellipse cx="112" cy="0" rx="40" ry="24" fill="#f4a7b4" opacity=".85"/>`);
  // 눈
  if (eyes === 'sleep') {
    g.push(`<path d="M-92 -62 Q-62 -40 -32 -62" stroke="${WHITE}" stroke-width="9" fill="none" stroke-linecap="round"/>`);
    g.push(`<path d="M32 -62 Q62 -40 92 -62" stroke="${WHITE}" stroke-width="9" fill="none" stroke-linecap="round"/>`);
  } else if (eyes === 'side') {
    for (const x of [-62, 62]) {
      g.push(`<ellipse cx="${x}" cy="-58" rx="33" ry="30" fill="#74c493"/>`);
      g.push(`<ellipse cx="${x + 14}" cy="-56" rx="11" ry="22" fill="#1f2430"/>`);
      g.push(`<path d="M${x - 36} -66 Q${x} -78 ${x + 36} -66 L${x + 36} -92 L${x - 36} -92Z" fill="${INK}"/>`);
      g.push(`<circle cx="${x + 20}" cy="-62" r="5" fill="${WHITE}"/>`);
    }
  } else {
    const big = eyes === 'sparkle';
    for (const x of [-62, 62]) {
      g.push(`<ellipse cx="${x}" cy="-62" rx="${big ? 38 : 33}" ry="${big ? 42 : 37}" fill="#74c493"/>`);
      g.push(`<ellipse cx="${x}" cy="-60" rx="${big ? 22 : 14}" ry="${big ? 34 : 28}" fill="#1f2430"/>`);
      g.push(`<circle cx="${x + 9}" cy="-80" r="${big ? 12 : 10}" fill="${WHITE}"/><circle cx="${x - 9}" cy="-44" r="${big ? 7 : 5}" fill="${WHITE}"/>`);
      if (big) g.push(`<path d="M${x - 8} -70 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3Z" fill="${WHITE}"/>`);
    }
  }
  // 코·입 (ㅅ자)
  g.push(`<path d="M-13 -8 L13 -8 L0 7Z" fill="#ee9aa6"/>`);
  g.push(`<path d="M0 7 L0 14 M0 14 Q-12 30 -26 34 M0 14 Q12 30 26 34" stroke="#3b4252" stroke-width="5" fill="none" stroke-linecap="round"/>`);
  if (opts.mouthOpen) g.push(`<ellipse cx="0" cy="30" rx="8" ry="6" fill="#ee9aa6"/>`);
  // 수염 (얇게)
  g.push(`<path d="M-150 2 L-215 -12 M-150 16 L-218 22 M150 2 L215 -12 M150 16 L218 22" stroke="#c9ccd3" stroke-width="4" stroke-linecap="round"/>`);
  g.push(`</g>`);
  return g.join('');
}

function pouch(x, y, r) {
  // 츄르 스틱: 길쭉한 빨간 파우치, 위쪽 뜯는 부분
  return `<g transform="translate(${x},${y}) rotate(${r})">
    <rect x="-34" y="-120" width="68" height="240" rx="12" fill="#e8343a"/>
    <path d="M-34 -96 h68" stroke="#fff" stroke-width="4" stroke-dasharray="7 6"/>
    <rect x="-34" y="-120" width="68" height="22" rx="8" fill="#c4242a"/>
    <rect x="-24" y="-60" width="48" height="120" rx="10" fill="#fff"/>
    <text x="0" y="-18" font-family="SUIT" font-weight="900" font-size="26" fill="#e8343a" text-anchor="middle">츄</text>
    <text x="0" y="16" font-family="SUIT" font-weight="900" font-size="26" fill="#e8343a" text-anchor="middle">르</text>
    <path d="M-12 40 q12 -14 24 0 q-12 14 -24 0" fill="#ffb3c1"/>
  </g>`;
}

function hand(x, y) {
  return `<g transform="translate(${x},${y})"><path d="M0 0 h220 v70 h-220z" fill="#ffd9c2"/>
    <rect x="-40" y="-8" width="60" height="86" rx="30" fill="#ffd9c2"/></g>`;
}

const b64 = f => fs.readFileSync('/home/user/link/assets/fonts/' + f).toString('base64');
const css = `@font-face{font-family:SUIT;src:url(data:font/ttf;base64,${b64('SUIT-Heavy.ttf')});font-weight:900}
@font-face{font-family:SUIT;src:url(data:font/ttf;base64,${b64('SUIT-ExtraBold.ttf')});font-weight:800}`;

function panel(n, bg, body, caption) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">
  <style>${css}</style>
  <rect width="1080" height="1080" fill="${bg}"/>
  ${body}
  <rect x="60" y="900" width="960" height="120" rx="30" fill="${INK}"/>
  <text x="540" y="980" font-family="SUIT" font-weight="800" font-size="56" fill="#ffd83d" text-anchor="middle">${caption}</text>
  </svg>`;
}

function tag(x, y, r, name) {
  return `<g transform="translate(${x},${y}) rotate(${r})">
    <path d="M0 -95 L0 -60" stroke="#c9a46b" stroke-width="5"/>
    <rect x="-95" y="-60" width="190" height="110" rx="22" fill="#fff" stroke="${INK}" stroke-width="7"/>
    <circle cx="0" cy="-40" r="9" fill="#ffd9c2" stroke="${INK}" stroke-width="4"/>
    <text x="0" y="22" font-family="SUIT" font-weight="900" font-size="54" fill="${INK}" text-anchor="middle">${name}</text>
  </g>`;
}

function laptop(x, y) {
  return `<g transform="translate(${x},${y})">
    <rect x="-230" y="-250" width="460" height="260" rx="18" fill="#8e96a3"/>
    <rect x="-205" y="-228" width="410" height="215" rx="8" fill="#cfe3f7"/>
    <path d="M-180 -190 h200 M-180 -160 h300 M-180 -130 h240 M-180 -100 h280" stroke="#9fb6cf" stroke-width="12" stroke-linecap="round"/>
    <path d="M-280 10 h560 l-40 50 h-480Z" fill="#6f7784"/>
  </g>`;
}

// 비뚤빼뚤 손글씨 흉내: 글자마다 기울기·높이·크기를 조금씩 다르게
function scribble(text, cx, y) {
  const rot = [-5, 4, -2, 5, -4, 3, -6, 4], dy = [3, -5, 4, -2, 6, -4, 1, -3], fs = [62, 56, 66, 58, 64, 54, 60, 63];
  const chars = [...text], gap = 72;
  const xs = []; let x = 0;
  for (const c of chars) { xs.push(x); x += c === ' ' ? 26 : gap; }
  const shift = cx - (xs[xs.length - 1]) / 2;
  return chars.map((c, i) => c === ' ' ? '' :
    `<text x="${shift + xs[i]}" y="${y + dy[i % 8]}" font-family="Hand" font-size="${fs[i % 8] + 30}"
      fill="#5ef2ff" stroke="#5ef2ff" stroke-width="4" stroke-linejoin="round" text-anchor="middle"
      transform="rotate(${rot[i % 8]} ${shift + xs[i]} ${y + dy[i % 8]})">${c}</text>`).join('');
}

function digitalHouse(x, y) {
  // 반짝이는 픽셀 상자 집 (앞면만, 고양이 몸을 가림)
  return `<g transform="translate(${x},${y})">
    <rect x="-250" y="-40" width="500" height="300" rx="24" fill="#2c2f6b"/>
    <rect x="-250" y="-40" width="500" height="300" rx="24" fill="none" stroke="#5ef2ff" stroke-width="10"/>
    <g fill="#5ef2ff" opacity=".85">
      <rect x="-215" y="10" width="26" height="26"/><rect x="-180" y="40" width="26" height="26"/>
      <rect x="170" y="10" width="26" height="26"/><rect x="200" y="220" width="26" height="26"/>
      <rect x="-200" y="190" width="26" height="26"/><rect x="150" y="190" width="26" height="26"/>
    </g>
    ${scribble('디지털 숨숨집', 0, 150)}
  </g>`;
}

function bubble(x, y, w, text, tailX) {
  return `<g><rect x="${x}" y="${y}" width="${w}" height="120" rx="60" fill="#fff" stroke="${INK}" stroke-width="7"/>
   <path d="M${tailX} ${y + 116} l30 54 l26 -56" fill="#fff" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>
   <rect x="${tailX - 4}" y="${y + 106}" width="66" height="16" fill="#fff"/>
   <text x="${x + w / 2}" y="${y + 78}" font-family="SUIT" font-weight="900" font-size="50" fill="${INK}" text-anchor="middle">${text}</text></g>`;
}


function hand2(x, y, r) { // 집사 손 (손바닥 펼침)
  return `<g transform="translate(${x},${y}) rotate(${r})">
    <rect x="-60" y="0" width="120" height="260" rx="40" fill="#ffd9c2" stroke="${INK}" stroke-width="6"/>
    <rect x="-62" y="-80" width="30" height="110" rx="15" fill="#ffd9c2" stroke="${INK}" stroke-width="6"/>
    <rect x="-28" y="-100" width="30" height="130" rx="15" fill="#ffd9c2" stroke="${INK}" stroke-width="6"/>
    <rect x="6" y="-95" width="30" height="125" rx="15" fill="#ffd9c2" stroke="${INK}" stroke-width="6"/>
    <rect x="40" y="-70" width="28" height="100" rx="14" fill="#ffd9c2" stroke="${INK}" stroke-width="6"/>
  </g>`;
}
function panelF(bg, body, caption) {
  const fsz = Math.min(56, Math.floor(880 / [...caption].length));
  return panel('', bg, body, caption).replace('font-size="56" fill="#ffd83d"', `font-size="${fsz}" fill="#ffd83d"`);
}
function mug(x, y, s, steam, full = true) {
  return `<g transform="translate(${x},${y}) scale(${s})">
    ${steam ? `<path d="M-30 -110 q-18 -30 0 -60 M10 -115 q-18 -30 0 -60 M50 -110 q-18 -30 0 -60" stroke="#c9ccd3" stroke-width="9" fill="none" stroke-linecap="round"/>` : ''}
    <path d="M70 -50 q60 0 60 45 q0 45 -60 45" stroke="${INK}" stroke-width="14" fill="none"/>
    <rect x="-80" y="-80" width="150" height="160" rx="22" fill="#fff" stroke="${INK}" stroke-width="7"/>
    ${full ? `<ellipse cx="-5" cy="-68" rx="66" ry="12" fill="#6b3f1f"/>` : ''}
  </g>`;
}
function dripBag(x, y, s, r) {
  return `<g transform="translate(${x},${y}) rotate(${r}) scale(${s})">
    <rect x="-75" y="-95" width="150" height="190" rx="10" fill="#f3e3c3" stroke="${INK}" stroke-width="7"/>
    <path d="M-75 -60 h150" stroke="#c9a46b" stroke-width="5" stroke-dasharray="10 7"/>
    <circle cx="0" cy="20" r="34" fill="#8a5a2b"/>
    <text x="0" y="82" font-family="SUIT" font-weight="900" font-size="30" fill="#6b3f1f" text-anchor="middle">드립백</text>
  </g>`;
}
function hugHands(x, y) {
  const F = 'fill="#ffd9c2" stroke="#1d1d1f" stroke-width="6"';
  // 손목·손바닥은 컵 양옆 아래, 손가락은 컵 앞면을 감싸듯 가로로
  return `<g transform="translate(${x},${y})">
    <rect x="-175" y="20" width="90" height="300" rx="40" ${F} transform="rotate(18 -130 20)"/>
    <rect x="85" y="20" width="90" height="300" rx="40" ${F} transform="rotate(-18 130 20)"/>
    <rect x="-118" y="-10" width="105" height="34" rx="17" ${F}/>
    <rect x="-118" y="26" width="110" height="34" rx="17" ${F}/>
    <rect x="-112" y="62" width="100" height="34" rx="17" ${F}/>
    <rect x="13" y="-10" width="105" height="34" rx="17" ${F}/>
    <rect x="8" y="26" width="110" height="34" rx="17" ${F}/>
    <rect x="12" y="62" width="100" height="34" rx="17" ${F}/>
    <rect x="-60" y="-50" width="30" height="62" rx="15" ${F} transform="rotate(30 -45 -20)"/>
    <rect x="30" y="-50" width="30" height="62" rx="15" ${F} transform="rotate(-30 45 -20)"/>
  </g>`;
}
const heart = (x, y, s, c) => `<path transform="translate(${x},${y}) scale(${s})" d="M0 -10 c-20 -30 -60 -10 -40 20 l40 40 l40 -40 c20 -30 -20 -50 -40 -20Z" fill="${c}"/>`;
const sofa = `<g><rect x="80" y="560" width="920" height="260" rx="60" fill="#c98b6b" stroke="${INK}" stroke-width="7"/>
  <rect x="60" y="480" width="140" height="340" rx="60" fill="#b5785a" stroke="${INK}" stroke-width="7"/>
  <rect x="880" y="480" width="140" height="340" rx="60" fill="#b5785a" stroke="${INK}" stroke-width="7"/>
  <rect x="120" y="820" width="40" height="50" fill="#6b4a3a"/><rect x="920" y="820" width="40" height="50" fill="#6b4a3a"/></g>`;
// 소파에 누운 집사 (머리 왼쪽)
function person(sweat) {
  return `<g>
    <rect x="300" y="560" width="560" height="120" rx="60" fill="#7fa7d9" stroke="${INK}" stroke-width="7"/>
    <rect x="780" y="580" width="180" height="80" rx="40" fill="#5b6b8c" stroke="${INK}" stroke-width="7"/>
    <circle cx="250" cy="580" r="80" fill="#ffd9c2" stroke="${INK}" stroke-width="7"/>
    <path d="M175 560 q20 -90 120 -60 q-50 -10 -60 40 q-30 -10 -60 20Z" fill="#3b2a20"/>
    <path d="M225 585 q12 8 24 0 M265 585 q12 8 24 0" stroke="${INK}" stroke-width="6" fill="none" stroke-linecap="round"/>
    <path d="M245 620 q12 -8 24 0" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round"/>
    ${sweat ? `<path d="M330 500 q-14 26 0 38 q14 -12 0 -38Z" fill="#7cc8ff" stroke="#3b8fd6" stroke-width="4"/>` : ''}
  </g>`;
}
const band = (svg) => svg.replace(/<\/g>$/, `<path d="M-165 -120 Q0 -165 165 -120 L170 -78 Q0 -122 -170 -78Z" fill="#fff" stroke="${INK}" stroke-width="5"/>
  <text x="0" y="-100" font-family="SUIT" font-weight="900" font-size="40" fill="#e8343a" text-anchor="middle">필승</text>
  <path d="M160 -100 l60 30 l-10 -45Z M160 -95 l55 55 l5 -45Z" fill="#fff" stroke="${INK}" stroke-width="4"/></g>`);
function giftBox(x, y, s) {
  return `<g transform="translate(${x},${y}) scale(${s})">
    <rect x="-110" y="-60" width="220" height="160" rx="12" fill="#ff8fa3" stroke="${INK}" stroke-width="7"/>
    <rect x="-125" y="-95" width="250" height="50" rx="10" fill="#ff6b81" stroke="${INK}" stroke-width="7"/>
    <rect x="-18" y="-95" width="36" height="195" fill="#ffd83d" stroke="${INK}" stroke-width="5"/>
    <path d="M0 -95 c-60 -70 -110 -10 -40 0 M0 -95 c60 -70 110 -10 40 0" stroke="#ffd83d" stroke-width="16" fill="none"/></g>`;
}
function sign(x, y, t) {
  return `<g transform="translate(${x},${y})"><rect x="-6" y="0" width="12" height="220" fill="#c9a46b"/>
    <rect x="-170" y="-110" width="340" height="130" rx="18" fill="#fff" stroke="${INK}" stroke-width="7"/>
    <text x="0" y="-25" font-family="SUIT" font-weight="900" font-size="64" fill="#e8343a" text-anchor="middle">${t}</text></g>`;
}
const drop = (x, y, k) => `<path transform="translate(${x},${y}) scale(${k})" d="M0 0 C-12 20 -22 34 -22 46 A22 22 0 0 0 22 46 C22 34 12 20 0 0Z" fill="#7cc8ff" stroke="#3b8fd6" stroke-width="5"/>`;
const tears = (cx, cy, s) => `<g transform="translate(${cx},${cy}) scale(${s})">${drop(-66,30,1)}${drop(66,30,1)}${drop(-80,110,0.7)}${drop(80,110,0.7)}</g>`;
const mirror = (x, svg) => `<g transform="translate(${x},0) scale(-1,1) translate(${-x},0)">${svg}</g>`;
function head(x, y, s, hair, tired) {
  return `<g transform="translate(${x},${y}) scale(${s})">
    <rect x="-60" y="40" width="120" height="120" rx="40" fill="${['#5b6b8c','#8c5b6b','#6b8c5b','#8c7a5b'][Math.abs(Math.round(x+y))%4]}"/>
    <circle r="55" fill="#ffd9c2" stroke="${INK}" stroke-width="5"/>
    <path d="M-55 -5 q55 -80 110 0 q-10 -55 -55 -57 q-45 2 -55 57Z" fill="${hair}"/>
    ${tired ? `<path d="M-30 5 q10 8 20 0 M10 5 q10 8 20 0" stroke="${INK}" stroke-width="5" fill="none"/><path d="M-12 30 q12 -8 24 0" stroke="${INK}" stroke-width="5" fill="none"/>`
            : `<circle cx="-18" cy="5" r="5" fill="${INK}"/><circle cx="18" cy="5" r="5" fill="${INK}"/><path d="M-12 28 h24" stroke="${INK}" stroke-width="5"/>`}
  </g>`;
}
const desk = `<rect x="80" y="660" width="920" height="40" rx="10" fill="#b5785a" stroke="${INK}" stroke-width="6"/>
  <rect x="140" y="560" width="200" height="40" rx="6" fill="#7fa7d9" stroke="${INK}" stroke-width="5"/>
  <rect x="150" y="600" width="190" height="40" rx="6" fill="#ff8fa3" stroke="${INK}" stroke-width="5"/>
  <rect x="130" y="620" width="210" height="40" rx="6" fill="#ffd36b" stroke="${INK}" stroke-width="5"/>
  <rect x="420" y="600" width="260" height="60" rx="6" fill="#fff" stroke="${INK}" stroke-width="5"/>
  <path d="M550 600 V660" stroke="${INK}" stroke-width="4"/>`;
const lamp = `<path d="M960 660 V420 l-80 -40" stroke="${INK}" stroke-width="12" fill="none"/><path d="M840 360 l80 40 l-40 50Z" fill="#ffd83d" stroke="${INK}" stroke-width="6"/>`;

// ep18 퇴근 마중
const door = (x) => `<g transform="translate(${x},0)">
  <rect x="-170" y="150" width="340" height="690" rx="10" fill="#6b4a3a" stroke="${INK}" stroke-width="8"/>
  <rect x="-140" y="180" width="280" height="290" rx="8" fill="none" stroke="#523628" stroke-width="8"/>
  <rect x="-140" y="500" width="280" height="300" rx="8" fill="none" stroke="#523628" stroke-width="8"/>
  <rect x="100" y="470" width="34" height="90" rx="10" fill="#d9c27a" stroke="${INK}" stroke-width="5"/></g>`;
const floor = (c) => `<rect x="0" y="780" width="1080" height="300" fill="${c}"/>`;
const shoes = `<g><ellipse cx="160" cy="840" rx="70" ry="22" fill="#3b3b44"/><ellipse cx="250" cy="850" rx="70" ry="22" fill="#55555f"/></g>`;
function legs(x) { // 집사 다리 (무릎 아래만)
  return `<g transform="translate(${x},0)">
    <rect x="-95" y="260" width="80" height="560" rx="20" fill="#3d4a66" stroke="${INK}" stroke-width="7"/>
    <rect x="15" y="260" width="80" height="560" rx="20" fill="#3d4a66" stroke="${INK}" stroke-width="7"/>
    <path d="M-110 820 h100 q30 0 30 30 h-130Z" fill="#2a2a30" stroke="${INK}" stroke-width="6"/>
    <path d="M0 820 h100 q30 0 30 30 h-130Z" fill="#2a2a30" stroke="${INK}" stroke-width="6"/>
    <rect x="-60" y="300" width="0" height="0"/></g>`;
}
function bag(x, y) {
  return `<g transform="translate(${x},${y})"><path d="M-50 -60 q50 -60 100 0" stroke="${INK}" stroke-width="10" fill="none"/>
    <rect x="-80" y="-60" width="160" height="130" rx="18" fill="#a0785a" stroke="${INK}" stroke-width="7"/></g>`;
}
const lightBeam = `<path d="M380 150 L700 150 L860 880 L220 880Z" fill="#fff3c4" opacity=".35"/>`;
const zzz = `<text x="760" y="520" font-family="SUIT" font-weight="900" font-size="64" fill="#c9d3ff">z</text><text x="820" y="460" font-family="SUIT" font-weight="900" font-size="80" fill="#c9d3ff">Z</text>`;


// ep27 연말 선물
function gift(x, y, s, c) {
  return `<g transform="translate(${x},${y}) scale(${s})">
    <rect x="-90" y="-60" width="180" height="140" rx="10" fill="${c}" stroke="${INK}" stroke-width="7"/>
    <rect x="-100" y="-90" width="200" height="40" rx="8" fill="${c}" stroke="${INK}" stroke-width="7"/>
    <rect x="-14" y="-90" width="28" height="170" fill="#ffd83d" stroke="${INK}" stroke-width="5"/>
    <path d="M0 -90 c-50 -60 -95 -10 -35 0 M0 -90 c50 -60 95 -10 35 0" stroke="#ffd83d" stroke-width="14" fill="none"/></g>`;
}
const floorG = `<rect x="0" y="780" width="1080" height="300" fill="#f2dcc4"/>`;

// ep29 올해 연말 선물은 턱시 (진짜 이야기, 2026-12-14)
function phone(x, y, lines, color) {
  return `<g transform="translate(${x},${y})"><rect x="-150" y="-230" width="300" height="460" rx="40" fill="${INK}"/>
    <rect x="-130" y="-200" width="260" height="400" rx="20" fill="#f2f3f6"/>
    ${lines.map((t, i) => `<text x="0" y="${-90 + i * 80}" font-family="SUIT" font-weight="900" font-size="${i ? 46 : 54}" fill="${i ? (color || INK) : INK}" text-anchor="middle">${t}</text>`).join('')}</g>`;
}
function chatLaptop(x, y, t1, t2) {
  return laptop(x, y) + `<g transform="translate(${x},${y})">
    <rect x="-205" y="-228" width="410" height="215" rx="8" fill="#cfe3f7"/>
    <rect x="-40" y="-210" width="230" height="60" rx="20" fill="#fff"/><text x="75" y="-170" font-family="SUIT" font-weight="900" font-size="30" fill="${INK}" text-anchor="middle">${t1}</text>
    <rect x="-190" y="-130" width="260" height="60" rx="20" fill="#e8823d"/><text x="-60" y="-90" font-family="SUIT" font-weight="900" font-size="30" fill="#fff" text-anchor="middle">${t2}</text></g>`;
}
const me = (x, y, sc, tired) => head(x, y, sc, '#3b2a20', tired).replace(/<rect([^>]*?)fill="#[0-9a-f]{6}"/, '<rect$1fill="#6b8c5b"');
const floorW = `<rect x="0" y="780" width="1080" height="300" fill="#e9e1f2"/>`;
const p1 = panelF('#eef4fb',
  floorW + me(330, 600, 1.4, false) + phone(760, 560, ['스레드', '시작!'], '#3b6fd6') +
  bubble(60, 40, 520, '나도 해 볼까?', 300),
  '올해 10월, 스레드를 시작했다');
const p2 = panelF('#fdf3e7',
  floorW + me(200, 640, 1.1, false) + chatLaptop(620, 720, '오늘 핫딜 올려 줘', '네, 글 써 볼게요') +
  bubble(260, 40, 560, '클로드야 부탁해', 500),
  '클로드랑 판매글을 올리기 시작');
const p3 = panelF('#e9ebf0',
  floorW + me(300, 600, 1.4, true) +
  `<g transform="translate(760,560)"><rect x="-150" y="-230" width="300" height="460" rx="40" fill="${INK}"/><rect x="-130" y="-200" width="260" height="400" rx="20" fill="#f2f3f6"/></g>` +
  cat(700, 400, 0.16, 'wide') + cat(820, 400, 0.16, 'sleep') + cat(700, 560, 0.16, 'sparkle') + cat(820, 560, 0.16, 'side') +
  heart(760, 690, 0.5, '#ff8fa3') +
  bubble(40, 40, 560, '나만 고양이 없어...', 300),
  '남의 고양이만 구경하던 날');
const p4 = panelF('#fdf3e7',
  floorW + me(200, 640, 1.1, false) + chatLaptop(620, 720, '고양이 그려 줄래?', '그림은 잘 못 그려요..') +
  bubble(300, 40, 600, '클로드는 그림이 약하대', 500),
  '클로드한테 부탁해 봤는데');
const idea = `<g transform="translate(300,330)"><circle r="56" fill="#ffd83d" stroke="${INK}" stroke-width="7"/><rect x="-24" y="50" width="48" height="34" rx="6" fill="#c9ccd3" stroke="${INK}" stroke-width="6"/>
  <path d="M-100 -60 l-30 -24 M100 -60 l30 -24 M0 -86 v-36" stroke="#ffd83d" stroke-width="10" stroke-linecap="round"/></g>`;
const p5 = panelF('#fff7e0',
  floorW + me(300, 620, 1.4, false) + idea + chatLaptop(780, 760, '괜찮아, 그려 봐!', '네, 그려 볼게요') +
  bubble(380, 40, 640, '그것도 밈이 될 수 있잖아!', 520),
  '클로드 그림도 밈이 될 수 있잖아?');
const p6 = panelF('#fdf3e7',
  floorW + cat(620, 400, 0.62, 'wide', { mouthOpen: true }) + chatLaptop(620, 760, '고양이 그려 줘', '짠, 턱시도 고양이') +
  me(180, 660, 1.0, false) +
  bubble(380, 20, 520, '안녕 집사냥', 620),
  '그렇게 턱시가 왔다');
const p7 = panelF('#fff7e0',
  floorW + cat(540, 560, 0.8, 'sparkle', { mouthOpen: true }) + tag(540, 715, -6, '턱시') +
  bubble(240, 30, 600, '이름 생겼다냥!', 520),
  '이름도 댓글로 같이 지어 줌');
const p8 = panelF('#eef4fb',
  floorW + me(260, 620, 1.2, false) + cat(700, 620, 0.62, 'sparkle') +
  heart(480, 300, 0.9, '#ff8fa3') + heart(560, 230, 0.6, '#ffc2cf') +
  phone(900, 330, ['턱시', '보러 옴'], '#e8343a').replace('translate(900,330)', 'translate(900,330) scale(0.55)'),
  '판매글보다 턱시를 더 봐 줌ㅋㅋ');
const p9 = panelF('#fff0f3',
  floorG + `<g transform="translate(540,760)"><rect x="-260" y="-140" width="520" height="220" rx="14" fill="#e8343a" stroke="${INK}" stroke-width="8"/>
    <rect x="-24" y="-140" width="48" height="220" fill="#ffd83d" stroke="${INK}" stroke-width="5"/></g>` +
  cat(540, 520, 0.7, 'sparkle', { mouthOpen: true }) +
  `<path d="M540 470 c-70 -60 -120 -10 -45 0 M540 470 c70 -60 120 -10 45 0" stroke="#ffd83d" stroke-width="18" fill="none" transform="translate(0,-95)"/>` +
  heart(170, 330, 0.9, '#ff8fa3') + heart(910, 300, 0.7, '#ffc2cf') +
  bubble(60, 30, 720, '내가 집사 선물이다냥', 300),
  '올해 내 진짜 연말 선물은 턱시');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1080 } });
  for (const [i, svg] of [p1, p2, p3, p4, p5, p6, p7, p8, p9].entries()) {
    await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/p${i + 1}.png`, clip: { x: 0, y: 0, width: 1080, height: 1080 } });
  }
  await browser.close();
})();
