// テストで絶対に音を出さないための保険（2026-11-08 検証中に音が漏れて再発防止）。
// 使い方: ブラウザを起動するスクリプトの「一番最初の import」に  import './mute-auto.mjs'  を置くだけ（tools/ からは '../mute-auto.mjs'）。
// 読み込んだ時点で playwright の chromium/webkit/firefox を差し替える:
//   launch → --mute-audio を必ず足す / newContext・newPage・launchPersistentContext → 作った全部に mute.mjs の muteContext を掛ける。
// スクリプト側で muteContext を呼んでいても二重に掛かるだけで害はない。同じ mute.mjs と並べて置く
import pw from 'playwright'
import { muteContext, MUTE_LAUNCH } from './mute.mjs'

const withMute = o => ({ ...(o || {}), args: [...((o && o.args) || []), ...MUTE_LAUNCH.args] })
// 2026-11-29 本人「ちょいちょい App Store 開くんやけど」: 公開版の本物の広告を iPhone のふりで読み込むと、広告の中身（他社の配信）が
// itms-apps:// などへ飛ばし、Mac の App Store が開いていた。テストでは広告の枠（忍者の iframe）までは読み、その中の他社の中身は読まない。
// http(s) 以外へのリクエストと apple.com も止める
async function guardContext(c) {
  if (c.__adGuard) return; c.__adGuard = true
  await c.route('**/*', r => {
    let u; try { u = new URL(r.request().url()) } catch (e) { return r.abort() }
    if (!/^(https?|data|blob):$/.test(u.protocol)) return r.abort()
    if (/(^|\.)apple\.com$/.test(u.hostname)) return r.abort()
    let sub = false; try { sub = !!r.frame().parentFrame() } catch (e) {}
    if (sub && !/(^|\.)(shinobi|cnobi)\.jp$/.test(u.hostname) && !/^(data|blob):$/.test(u.protocol)) return r.abort()
    return r.fallback()
  })
}
function wrapBrowser(b) {
  if (b.__muteAuto) return b
  b.__muteAuto = true
  const nc = b.newContext.bind(b), np = b.newPage.bind(b)
  b.newContext = async (...a) => { const c = await nc(...a); await muteContext(c); await guardContext(c); return c }
  b.newPage = async (...a) => { const p = await np(...a); await muteContext(p.context()); await guardContext(p.context()); return p }
  return b
}
for (const k of ['chromium', 'webkit', 'firefox']) {
  const bt = pw[k]
  if (!bt || bt.__muteAuto) continue
  bt.__muteAuto = true
  const launch = bt.launch.bind(bt), persist = bt.launchPersistentContext.bind(bt)
  bt.launch = async o => wrapBrowser(await launch(withMute(o)))
  bt.launchPersistentContext = async (dir, o) => { const c = await persist(dir, withMute(o)); await muteContext(c); return c }
}
