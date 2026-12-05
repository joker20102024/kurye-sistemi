"use client";

import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { doc, getDoc, runTransaction, serverTimestamp } from "firebase/firestore";
import { auth, db } from "./lib/firebase";

export default function BarkodOkuyucu() {
  const video = useRef<HTMLVideoElement>(null);
  const [acik, setAcik] = useState(false);
  const [mesaj, setMesaj] = useState("");
  const [basarili, setBasarili] = useState(false);
  const [bekliyor, setBekliyor] = useState(false);

  const [kameralar, setKameralar] = useState<MediaDeviceInfo[]>([]);
  const [kameraId, setKameraId] = useState("");

  useEffect(() => {
    try {
      setKameraId(localStorage.getItem("haktan-kamera") || "");
    } catch {}
  }, []);

  async function kameralariListele() {
    try {
      const cihazlar = await navigator.mediaDevices.enumerateDevices();
      setKameralar(cihazlar.filter(d => d.kind === "videoinput"));
    } catch {}
  }

  async function paketAl(kod: string) {
    const user = auth.currentUser;
    if (!user) throw new Error("Giris yapmalisiniz.");

    kod = kod.trim();
    let ref;

    if (/^TY:\d+$/.test(kod)) {
      const eslesme = await getDoc(doc(db, "kurye_barkodlar", kod));

      if (!eslesme.exists()) {
        throw new Error("Trendyol paketi henuz aktarilmamis.");
      }

      ref = doc(db, "trendyol_siparisler", eslesme.data().belgeId);

    } else if (/^TEL:\d+$/.test(kod)) {
      ref = doc(db, "telefon_siparisler", "TEL-" + kod.slice(4));

    } else if (/^YS:\d+$/.test(kod)) { const eslesme = await getDoc(doc(db, "kurye_barkodlar", kod)); if (!eslesme.exists()) throw new Error("Yemeksepeti paketi henuz aktarilmamis."); const belgeId = String(eslesme.data().belgeId || ""); if (!/^[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/.test(belgeId)) throw new Error("Gecersiz paket eslesmesi."); kod = "YS:" + belgeId; ref = doc(db, "yemeksepeti_siparisler", belgeId); } else if (/^YS:[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/i.test(kod)) {
      kod = "YS:" + kod.slice(3).toLowerCase();
      ref = doc(db, "yemeksepeti_siparisler", kod.slice(3));

    } else {
      throw new Error("Gecersiz Haktan barkodu.");
    }

    return await runTransaction(db, async tx => {
      const snap = await tx.get(ref);

      if (!snap.exists()) {
        throw new Error("Paket henuz sisteme aktarilmamis.");
      }

      const data = snap.data();

      if (data.barkod !== kod) {
        throw new Error("Barkod eslesmedi.");
      }

      if (data.durum !== "Aktif" || data.test || data.teslimTalebi) {
        throw new Error("Bu paket aktif degil.");
      }

      if (data.kuryeId === user.uid) {
        return "Bu paket zaten sizin uzerinizde.";
      }

      if (data.kuryeId) {
        throw new Error("Paket baska kuryeye atanmis.");
      }

      tx.update(ref, {
        kuryeId: user.uid,
        kuryeAlmaTarihi: serverTimestamp()
      });

      return "PAKET UZERINIZE ALINDI";
    });
  }

  useEffect(() => {
    if (!acik || !video.current) return;

    let kapandi = false;
    let okundu = false;
    let durdur: (() => void) | undefined;

    const reader = new BrowserMultiFormatReader();

    reader.decodeFromConstraints(
      {
        audio: false,
        video: kameraId ? { deviceId: { exact: kameraId } } : { facingMode: { ideal: "environment" } }
      },
      video.current,
      (result, error, controls) => {
        if (!result || kapandi || okundu) return;

        okundu = true;
        controls.stop();
        setAcik(false);
        setBekliyor(true);

        paketAl(result.getText())
          .then(m => {
            setBasarili(true);
            setMesaj(m);
            navigator.vibrate?.(150);
          })
          .catch(e => {
            setBasarili(false);
            setMesaj(
              e?.code === "permission-denied"
                ? "Paket kullanilamiyor veya baska kuryeye atanmis."
                : e.message || "Paket alinamadi."
            );
          })
          .finally(() => setBekliyor(false));
      }
    ).then(controls => {
      if (kapandi || okundu) controls.stop();
      else { durdur = () => controls.stop(); void kameralariListele(); }
    }).catch(() => {
      if (!kapandi && !okundu) {
        setAcik(false);
        setBasarili(false);
        setMesaj("Kamera acilamadi. Kamera iznini kontrol edin.");
      }
    });

    return () => {
      kapandi = true;
      durdur?.();
    };
  }, [acik, kameraId]);

  return (
    <div className="space-y-3">
      <div className="bg-zinc-900 rounded-xl p-3 space-y-2">
        <label className="block text-sm font-bold text-zinc-300">
          KAMERA SEC
        </label>
        <select
          value={kameraId}
          disabled={bekliyor}
          onChange={e => {
            const id = e.target.value;
            setKameraId(id);
            try { localStorage.setItem("haktan-kamera", id); } catch {}
          }}
          className="w-full bg-zinc-800 text-white rounded-xl p-3 border border-zinc-700"
        >
          <option value="">Otomatik arka kamera</option>
          {kameralar.map((k, i) => (
            <option key={k.deviceId} value={k.deviceId}>
              {k.label || "Kamera " + (i + 1)}
            </option>
          ))}
        </select>
        <p className="text-xs text-zinc-400">
          Kameralari listelemek icin once barkod okuyucuyu acin.
        </p>
      </div>

      <button
        disabled={bekliyor}
        onClick={() => {
          setMesaj("");
          setAcik(v => !v);
        }}
        className="w-full bg-orange-600 rounded-2xl p-5 text-xl font-black text-white disabled:opacity-50"
      >
        {bekliyor ? "PAKET ALINIYOR..." : acik ? "KAMERAYI KAPAT" : "BARKOD OKUT"}
      </button>

      {acik && (
        <div className="bg-zinc-900 rounded-2xl overflow-hidden p-3">
          <video
            ref={video}
            autoPlay
            muted
            playsInline
            className="w-full rounded-xl"
          />
          <p className="text-center text-zinc-400 mt-3">
            Fisteki barkodu kameraya gosterin.
          </p>
        </div>
      )}

      {mesaj && (
        <div className={
          "rounded-xl p-4 font-bold text-center " +
          (basarili ? "bg-green-950 text-green-300" : "bg-red-950 text-red-300")
        }>
          {mesaj}
        </div>
      )}
    </div>
  );
}
