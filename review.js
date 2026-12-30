/* NSReview — ช่องรับผลตรวจจากแอปแคปชั่น (ของแอปสัญญา · naituanoi-sku/camera/review.js)
 * กล่องข้อความเล่ม 21 #131 · เจ้าของเคาะ 30/12/2026
 * แอปสัญญาเป็นเจ้าของกติกาทั้งหมดในไฟล์นี้ · แอปแคปชั่นแค่โหลดแล้วเรียก
 *
 *   await NSReview.check({entryId, pid})
 *     -> {ok, canPrice, canCom, why, seller, name, ids, sell, com, sellEst, cost}
 *   await NSReview.applyCaptionReview({entryId, pid, price, com, by, reviewId, comWhy})
 *     com : "yes" | "no" (บังคับเลือก · เจ้าของเคาะ 30/12) · "" ได้เฉพาะตัวที่ค่าคอมใช้ไม่ได้ (check().canCom=false)
 *     -> {ok:true, dup, entryId, ids, sell, com} | {ok:false, code, why}
 *
 * กติกา : by ต้องเป็น จีจี้/กิลด์ · ของส่งซ่อมยังไม่กลับ = ไม่รับ · ขายตามสภาพ (repNext asis) ให้ค่าคอมได้
 *   "พัง" / "เสีย · ไม่ขาย" (ไม่ใช่ขายตามสภาพ) = ไม่รับค่าคอม · ค่าอุปกรณ์ยังไม่ยืนยัน = ไม่รับค่าคอม
 *   ค่าคอมเฉพาะเซลล์ มาย/ฟอร์ด ใบตั้งแต่ 2026-10-01 · เปลี่ยนผลเดิมข้ามวัน ต้องมี comWhy (ขึ้นรอกิลด์ยืนยัน)
 *   เซ็ต/ขายคู่ = ราคารวมช่องเดียว ลงทุกชิ้นในชุดเหมือนหน้าทุน/ขาย · reviewId ซ้ำ = ไม่เขียนซ้ำ (dup:true)
 */
(function (root) {
  "use strict";
  var VER = "review-2";
  var URL = "https://ueqfrddrkcihtabxtmuj.supabase.co";
  var KEY = "sb_publishable_r4BTqiPEuiQmZP1Qp8T9KA_EFbuOsUh";
  var TABLE = "camera_purchases";
  var COM_FROM = "2026-10-01", PARTS_FROM = "2026-10-27";
  var COM_FOR = ["มาย", "ฟอร์ด"], COM_EDIT = ["จีจี้", "กิลด์"];

  function H(extra) { var h = { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" }; for (var k in (extra || {})) h[k] = extra[k]; return h; }
  function has(list, name) { name = String(name || ""); return list.some(function (n) { return name.indexOf(n) >= 0; }); }
  function num(v) { var d = String(v == null ? "" : v).replace(/[^0-9.\-]/g, ""); return (d === "" || isNaN(Number(d))) ? NaN : Number(d); }
  function fmt(n) { return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function bkkDay(iso) { try { return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" }); } catch (e) { return ""; } }
  function normSn(s) { return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }
  function brokenWhy(t) { t = String(t || "").trim(); return t === "เสีย · ไม่ขาย" || /พัง/.test(t.replace(/ไม่\s*พัง/g, "")); }

  async function getRow(id) {
    var r = await fetch(URL + "/rest/v1/" + TABLE + "?id=eq." + encodeURIComponent(id) + "&select=id,date_key,entry", { headers: H(), cache: "no-store" });
    if (!r.ok) throw new Error("read " + r.status);
    var rows = await r.json(); return rows && rows[0] ? rows[0] : null;
  }

  // ชุดเดียวกับหน้าทุน/ขาย (_costRows) : setGroup เดียวกัน แล้วแยกตามบอดี้ · ชิ้นเดี่ยวอยู่คนเดียว
  function groupOf(entry, pid) {
    var ps = (entry.products || []).filter(function (p) { return p && p.id; });
    var me = ps.filter(function (p) { return p.id === pid; })[0]; if (!me) return null;
    var g = Number(me.setGroup || 0); if (!(g > 0)) return [me];
    var list = ps.filter(function (p) { return Number(p.setGroup || 0) === g; });
    var out = [], cur = [];
    list.forEach(function (p) { var t = String(p.type || ""); var body = (t !== "lens" && t !== "acc"); if (body && cur.length) { out.push(cur); cur = []; } cur.push(p); });
    if (cur.length) out.push(cur);
    for (var i = 0; i < out.length; i++) if (out[i].some(function (p) { return p.id === pid; })) return out[i];
    return [me];
  }

  function judge(row, pid) {
    var e = row.entry || {}, key = String(row.date_key || "");
    var grp = groupOf(e, pid);
    if (!grp) return { ok: false, code: "no_product", why: "ไม่เจอสินค้าในใบนี้" };
    var qc = e.qcByProd || {};
    var asis = grp.some(function (p) { return String(p.repNext || "") === "asis"; });
    var res = { ok: true, ids: grp.map(function (p) { return p.id; }), key: key, seller: String(e.salesName || "").trim(),
      name: grp.map(function (p) { return p.name || ""; }).join(" + "), sell: String(grp[0].sellPrice || ""),
      com: grp.map(function (p) { return p.comEval || ""; }).filter(Boolean)[0] || "",
      comAt: grp.map(function (p) { return p.comAt || ""; }).filter(Boolean)[0] || "",
      sellEst: String(grp.map(function (p) { return p.sellEst || ""; }).filter(Boolean)[0] || ""),
      cost: String(grp[0].costPrice || grp[0].price || ""), canPrice: true, canCom: true, why: "" };
    if (e._trashedAt || key.indexOf("__") === 0) return { ok: false, code: "no_entry", why: "ใบนี้ถูกลบแล้ว" };
    // ของส่งซ่อม : ยังไม่กลับ / กลับแล้วแต่ยังรอตัดสินใจ = คิดแคปชั่นไม่ได้ (ยกเว้นเปลี่ยนเป็นขายตามสภาพ)
    if (!asis) for (var i = 0; i < grp.length; i++) {
      var p = grp[i]; if (p.sendRepair !== true) continue;
      var q = qc[p.id] || {};
      if (q.repairBack !== true) return { ok: false, code: "repair_out", why: "ส่งซ่อมอยู่ ยังไม่กลับ" };
      if (q.repairRefused === true || q.repairResult === "partial" || q.repairResult === "notfixed")
        return { ok: false, code: "repair_decide", why: "ซ่อมไม่หาย รอตัดสินใจ (ขายตามสภาพ / ส่งใหม่)" };
    }
    function noCom(why) { res.canCom = false; res.why = why; }
    if (key < COM_FROM) noCom("ใบก่อน 1/10/2026 ไม่คิดค่าคอม");
    else if (!has(COM_FOR, res.seller)) noCom("ค่าคอมเฉพาะของมาย/ฟอร์ด");
    else if (!asis && grp.some(function (p) { return p.notReady === true && brokenWhy(p.notReadyWhy); })) noCom("ทีมเช็คแจ้งพัง/เสีย ไม่ได้ค่าคอม");
    else {
      var pt = grp[0]; var pn = String(pt.partsNeed || "").trim();
      if (pn && (key >= PARTS_FROM || String(pt.partsTouchAt || "").trim()) && !String(pt.partsSkipAt || "").trim()) {
        var okAt = Date.parse(pt.partsOkAt || "") || 0, tc = Date.parse(pt.partsTouchAt || "") || 0;
        if (!okAt) noCom("รอเจ้าของใบยืนยันค่าอุปกรณ์");
        else if (tc > okAt) noCom("รอเจ้าของใบยืนยันค่าอุปกรณ์อีกครั้ง");
      }
    }
    return res;
  }

  async function check(a) {
    try {
      var row = await getRow(String(a.entryId || ""));
      if (!row) return { ok: false, code: "no_entry", why: "ไม่เจอใบ · ไปกรอกในแอปสัญญา" };
      return judge(row, String(a.pid || ""));
    } catch (e) { return { ok: false, code: "net", why: "เน็ตหลุด ลองใหม่" }; }
  }

  async function pubFlag(entry, grp, sell, by, at) {
    for (var i = 0; i < grp.length; i++) {
      var p = grp[i]; var s = normSn(p.sn); var k = (s && s.length >= 4) ? s : ("PID_" + p.id);
      var id = "PF_" + k;
      var r = await fetch(URL + "/rest/v1/" + TABLE + "?id=eq." + encodeURIComponent(id) + "&select=entry", { headers: H(), cache: "no-store" });
      if (!r.ok) throw new Error("pf read " + r.status);
      var rows = await r.json(); var old = (rows && rows[0] && rows[0].entry) || {};
      var pf = Object.assign({}, old, { id: id, sn: s, product_id: p.id, name: old.name || p.name || "", sell: num(sell), priceSure: true, priceLevel: "sure", by: by, at: at, src: "caption-review" });
      if (old.cost === undefined) pf.cost = isNaN(num(p.costPrice || p.price)) ? "" : num(p.costPrice || p.price);
      var w = await fetch(URL + "/rest/v1/" + TABLE + "?on_conflict=id", { method: "POST", headers: H({ Prefer: "resolution=merge-duplicates" }), body: JSON.stringify([{ id: id, date_key: "__pflag__", entry: pf }]) });
      if (!w.ok) throw new Error("pf write " + w.status);
    }
  }

  async function applyCaptionReview(a) {
    a = a || {};
    var by = String(a.by || ""), rid = String(a.reviewId || ""), com = String(a.com || "");
    if (!has(COM_EDIT, by)) return { ok: false, code: "not_allowed", why: "ตรวจได้เฉพาะจีจี้/กิลด์" };
    if (!rid) return { ok: false, code: "bad_input", why: "ไม่มี reviewId" };
    if (com && com !== "yes" && com !== "no") return { ok: false, code: "bad_com", why: "ค่าคอมต้องเป็น ได้ / ไม่ได้ (หรือว่าง)" };
    var pn = num(a.price); if (!(pn > 0)) return { ok: false, code: "bad_price", why: "ราคาไม่ถูกต้อง" };
    var price = fmt(pn);
    try {
      for (var tryN = 0; tryN < 3; tryN++) {
        var row = await getRow(String(a.entryId || ""));
        if (!row) return { ok: false, code: "no_entry", why: "ไม่เจอใบ · ไปกรอกในแอปสัญญา" };
        var e = row.entry || {}; var j = judge(row, String(a.pid || ""));
        if (!j.ok) return j;
        var grp = (e.products || []).filter(function (p) { return p && j.ids.indexOf(p.id) >= 0; });
        if (grp.some(function (p) { return p.capReview && p.capReview.id === rid; })) {
          try { await pubFlag(e, grp, grp[0].sellPrice || price, by, new Date().toISOString()); } catch (_e) {}
          return { ok: true, dup: true, entryId: e.id, ids: j.ids, sell: String(grp[0].sellPrice || ""), com: j.com };
        }
        if (com && !j.canCom) return { ok: false, code: "com_blocked", why: j.why };
        if (!com && j.canCom) return { ok: false, code: "need_com", why: "เลือก ได้ / ไม่ได้ ค่าคอมก่อนบันทึก" };
        var at = new Date().toISOString(), reNew = null;
        if (com && (j.com === "yes" || j.com === "no") && com !== j.com && j.comAt && bkkDay(j.comAt) !== bkkDay(at)) {
          var w = String(a.comWhy || "").trim();
          if (!w) return { ok: false, code: "need_why", why: "เปลี่ยนผลค่าคอมที่ติ๊กไว้วันก่อน ต้องใส่เหตุผล" };
          var g0 = grp.filter(function (p) { return p.comEval; })[0] || grp[0];
          reNew = { from: j.com, fromBy: String(g0.comBy || ""), fromAt: j.comAt, to: com, by: by, at: at, why: w };
        }
        var oldSaved = e.savedAt;
        var prods = (e.products || []).map(function (p) {
          if (!p || j.ids.indexOf(p.id) < 0) return p;
          var o = Object.assign({}, p, { sellPrice: price, sellPriceBy: "", sellTypedBy: by, sellTypedAt: at, sellPriceTs: Date.parse(at), costPrice: (p.costPrice || p.price || ""),
            capReview: { id: rid, by: by, at: at, price: price, com: com, was: String(p.sellPrice || ""), src: "caption", v: VER } });
          if (com) {
            var was = String(p.comEval || ""); o.comEval = com; o.comBy = by; o.comAt = at;
            o.comWhy = reNew ? reNew.why : String(p.comWhy || ""); if (reNew) o.comRe = reNew;
            var lg = Array.isArray(p.comLog) ? p.comLog.slice() : []; lg.push({ v: com, was: was, by: by, at: at, why: (reNew ? reNew.why : "ตรวจจากแอปแคปชั่น") });
            if (lg.length > 20) lg = lg.slice(lg.length - 20); o.comLog = lg;
          }
          return o;
        });
        var ne = Object.assign({}, e, { products: prods, savedAt: at, _syncAt: at });
        var f = URL + "/rest/v1/" + TABLE + "?id=eq." + encodeURIComponent(row.id) + (oldSaved ? "&entry->>savedAt=eq." + encodeURIComponent(oldSaved) : "&entry->>savedAt=is.null");
        var pr = await fetch(f, { method: "PATCH", headers: H({ Prefer: "return=representation" }), body: JSON.stringify({ entry: ne }) });
        if (!pr.ok) throw new Error("write " + pr.status);
        var got = await pr.json();
        if (!got || !got.length) continue; // มีคนบันทึกใบนี้พอดี — อ่านใหม่แล้วลองอีกครั้ง
        try { await fetch(URL + "/rest/v1/" + TABLE + "?on_conflict=id", { method: "POST", headers: H({ Prefer: "resolution=merge-duplicates" }), body: JSON.stringify([{ id: "VAULT_" + row.id, date_key: "__vault__", entry: Object.assign({}, ne, { _vaultKey: row.date_key, _vaultAt: at }) }]) }); } catch (_v) {}
        try { await pubFlag(ne, grp, price, by, at); } catch (_p) {}
        return { ok: true, dup: false, entryId: row.id, ids: j.ids, sell: price, com: com || j.com };
      }
      return { ok: false, code: "busy", why: "ใบนี้มีคนแก้อยู่ ลองใหม่อีกครั้ง" };
    } catch (err) { return { ok: false, code: "net", why: "เน็ตหลุด ลองใหม่ (ส่งซ้ำได้ ไม่บันทึกซ้ำ)" }; }
  }

  var api = { version: VER, check: check, applyCaptionReview: applyCaptionReview, _judge: judge, _brokenWhy: brokenWhy };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.NSReview = api;
})(typeof window !== "undefined" ? window : globalThis);
