/* ==================================================================
   sw.js — bộ nhớ đệm ngoại tuyến của SIÊU MÁY TÍNH (bản bán riêng · SMR1)
   Đặt NGANG HÀNG với index.html trong kho (repo) của app Siêu Máy Tính.
   Khuôn "loại B" như app Quản trị / Xe Hợp Đồng:
     • Tên kho đệm gắn theo scope ⇒ mỗi app 1 bộ riêng, KHÔNG xoá nhầm kho của Sổ Nợ / app quy trình
       (mọi app cùng tên miền cuahangminhtri1-sono.github.io).
     • Mở trang: lấy bản mới trên mạng (chờ tối đa 4 giây) rồi mới lấy bản đã lưu ⇒ vừa tự lên bản mới,
       vừa mở được khi mất mạng.
   Mỗi lần đưa bản mới: đổi số ở PHIENBAN (v1 → v2 → v3…) thì máy khách mới nạp sw mới. (SMR15 = v15)
   ================================================================== */
const PHIENBAN  = "v15";   /* [SMT11] SMR15 */
const SCOPE     = self.registration.scope;            // mỗi app 1 bộ kho đệm riêng
const KHO_VO    = "vo-"    + PHIENBAN + "-" + SCOPE;  // trang app cùng tên miền
const KHO_NGOAI = "ngoai-" + PHIENBAN + "-" + SCOPE;  // thư viện ngoài (đường dẫn đã gắn số phiên bản)

/* Thư viện Firebase đúng phiên bản app đang dùng (10.12.5) — nạp sẵn để mất mạng vẫn mở được */
const NGOAI = [
  "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js",
  "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js",
  "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js"
];

/* Địa chỉ để Firebase tự lo — đệm lại là hỏng đồng bộ và hỏng đăng nhập. Ảnh mã QR gia hạn luôn lấy mới. */
const BO_QUA = [
  "firestore.googleapis.com", "identitytoolkit.googleapis.com",
  "securetoken.googleapis.com", "firebaseinstallations.googleapis.com",
  "firebaselogging-pa.googleapis.com", "google-analytics.com", "img.vietqr.io"
];

const HET_GIO = (p, ms) => Promise.race([
  p, new Promise((_, x) => setTimeout(() => x(new Error("het gio")), ms))
]);

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const vo = await caches.open(KHO_VO);
    // Nạp từng cái một: một tệp hỏng thì các tệp còn lại vẫn vào được kho.
    await Promise.all(["./", "./index.html"].map(u => vo.add(u).catch(() => {})));
    const ng = await caches.open(KHO_NGOAI);
    await Promise.all(NGOAI.map(u => ng.add(u).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const ten  = await caches.keys();
    const duoi = "-" + SCOPE;   // CHỈ xoá kho đệm CÙNG app này (cùng scope) mang phiên bản cũ
    await Promise.all(ten.map(k =>
      (k.slice(-duoi.length) === duoi && k !== KHO_VO && k !== KHO_NGOAI)
        ? caches.delete(k) : null));
    await self.clients.claim();
  })());
});

self.addEventListener("message", e => { if (e.data === "capNhat") self.skipWaiting(); });

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;

  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (BO_QUA.some(d => url.hostname.endsWith(d))) return;

  /* 1. Mở trang: ưu tiên bản mới trên mạng, chờ tối đa 4 giây rồi lấy bản đã lưu. */
  if (req.mode === "navigate") {
    e.respondWith((async () => {
      const vo = await caches.open(KHO_VO);
      /* [SMT4] mạng chậm quá 4 giây thì mở bản đã lưu, nhưng bản mới vẫn tải tiếp và được lưu cho lần mở sau */
      let luu = null;
      const mang = fetch(req).then(res => {
        if (res && res.ok) {
          const goc = url.pathname === new URL("./", self.location).pathname ||
                      url.pathname === new URL("./index.html", self.location).pathname;
          luu = Promise.all([vo.put(req, res.clone()), goc ? vo.put("./index.html", res.clone()) : null]).catch(() => {});
        }
        return res;
      });
      try { e.waitUntil(mang.then(() => luu, () => null)); } catch (x) {}
      try {
        return await HET_GIO(mang, 4000);
      } catch (err) {
        return (await vo.match(req)) || (await vo.match("./index.html")) ||
               (await vo.match("./"))  || new Response(
                 "<meta charset=utf-8><body style='font:16px system-ui;padding:28px'>Chưa có bản lưu trên máy. Nối mạng và mở lại một lần.",
                 { headers: { "Content-Type": "text/html; charset=utf-8" } });
      }
    })());
    return;
  }

  /* 2. Thư viện ngoài (Firebase, phông chữ): đường dẫn đã gắn số phiên bản → lấy thẳng bản đã lưu. */
  if (url.origin !== self.location.origin) {
    e.respondWith((async () => {
      const ng = await caches.open(KHO_NGOAI);
      const co = await ng.match(req);
      if (co) return co;
      try {
        const res = await fetch(req);
        if (res && (res.ok || res.type === "opaque")) ng.put(req, res.clone());
        return res;
      } catch (err) {
        return new Response("", { status: 504, statusText: "Ngoai tuyen" });
      }
    })());
    return;
  }

  /* 3. Tệp cùng tên miền: trả bản đã lưu ngay, đồng thời làm mới ngầm cho lần sau. */
  e.respondWith((async () => {
    const vo  = await caches.open(KHO_VO);
    const co  = await vo.match(req);
    const moi = fetch(req).then(res => { if (res && res.ok) vo.put(req, res.clone()); return res; })
                          .catch(() => null);
    return co || (await moi) || new Response("", { status: 504, statusText: "Ngoai tuyen" });
  })());
});
