"use client";

import { useEffect, useState } from "react";
import {
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  User
} from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  query,
  where,
  onSnapshot,
  runTransaction,
  serverTimestamp
} from "firebase/firestore";
import { auth, db } from "./lib/firebase";
import BarkodOkuyucu from "./BarkodOkuyucu";

type Siparis = {
  id: string;
  kaynak: "Trendyol" | "Telefon" | "Yemeksepeti";
  odeme?: string;
  tahsilatKurus?: number | null;
  toplamKurus?: number | null;
  not?: string;
  musteri?: string;
  adres?: string;
  siparisNo: string;
  siparisKodu: string;
  aramaNumarasi: string;
  durum: string;
  test?: boolean;
  teslimTalebi?: boolean;
  teslimHatasi?: string;
};

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [yetkili, setYetkili] = useState(false);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [siparisler, setSiparisler] = useState<Siparis[]>([]);
  const [hata, setHata] = useState("");
  const [islem, setIslem] = useState("");
  const [giris, setGiris] = useState(false);
  const [kullaniciAdi, setKullaniciAdi] = useState("");
  const [sifre, setSifre] = useState("");

  useEffect(() => {
    let version = 0;

    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      const current = ++version;

      setUser(u);
      setYetkili(false);
      setSiparisler([]);
      setYukleniyor(true);
      setHata("");

      try {
        if (u) {
          const snap = await getDoc(
            doc(db, "yetkili_kuryeler", u.uid)
          );

          if (current !== version) return;

          setYetkili(snap.exists());
        }
      } catch {
        if (current === version) {
          setHata("Yetki kontrolu yapilamadi.");
        }
      } finally {
        if (current === version) {
          setYukleniyor(false);
        }
      }
    });

    return () => {
      version++;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user || !yetkili) return;

    let trendyol: Siparis[] = [];
    let telefon: Siparis[] = []; let yemeksepeti: Siparis[] = [];

    function guncelle() {
      setSiparisler([...trendyol, ...telefon, ...yemeksepeti]);
    }

    const stopTrendyol = onSnapshot(
      query(collection(db, "trendyol_siparisler"), where("kuryeId", "==", user.uid)),
      (snapshot) => {
        trendyol = snapshot.docs.filter(d => d.data().durum === "Aktif").map((d) => ({
          ...d.data(),
          id: d.id,
          kaynak: "Trendyol"
        })) as Siparis[];
        guncelle();
      },
      () => {
        trendyol = [];
        guncelle();
        setHata("Trendyol siparisleri alinamadi.");
      }
    );

    const stopYemeksepeti = onSnapshot(
      query(collection(db, "yemeksepeti_siparisler"), where("kuryeId", "==", user.uid)),
      snapshot => {
        yemeksepeti = snapshot.docs.filter(d => d.data().durum === "Aktif").map(d => ({
          ...d.data(), id: d.id, kaynak: "Yemeksepeti"
        })) as Siparis[];
        guncelle();
      },
      () => {
        yemeksepeti = [];
        guncelle();
        setHata("Yemeksepeti siparisleri alinamadi.");
      }
    );
    const stopTelefon = onSnapshot(
      query(collection(db, "telefon_siparisler"), where("kuryeId", "==", user.uid)),
      (snapshot) => {
        telefon = snapshot.docs.filter(d => d.data().durum === "Aktif").map((d) => ({
          ...d.data(),
          id: d.id,
          kaynak: "Telefon"
        })) as Siparis[];
        guncelle();
      },
      () => {
        telefon = [];
        guncelle();
        setHata("Telefon siparisleri alinamadi.");
      }
    );

    return () => {
      stopTrendyol();
      stopTelefon(); stopYemeksepeti();
    };

  }, [user, yetkili]);

  async function kullaniciGiris() {
    const username = kullaniciAdi.trim().toLowerCase();

    if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
      setHata("Gecerli kullanici adi girin.");
      return;
    }

    if (!sifre) {
      setHata("Sifre girin.");
      return;
    }

    setGiris(true);
    setHata("");

    try {
      await signInWithEmailAndPassword(
        auth,
        username + "@haktan.invalid",
        sifre
      );
      setSifre("");
    } catch (e: any) {
      setHata(
        e?.code === "auth/invalid-credential" ||
        e?.code === "auth/wrong-password" ||
        e?.code === "auth/user-not-found"
          ? "Kullanici adi veya sifre hatali."
          : "Giris yapilamadi. Tekrar deneyin."
      );
    } finally {
      setGiris(false);
    }
  }

  async function cikis() {
    try {
      await signOut(auth);
    } catch {
      setHata("Cikis yapilamadi.");
    }
  }

  async function teslimEt(id: string, kaynak: Siparis["kaynak"]) {
    if (!user || !yetkili || islem) return;

    if (!window.confirm("Siparis teslim edildi mi?")) return;

    setIslem(id);
    setHata("");

    try {
      const ref = doc(db, kaynak === "Telefon" ? "telefon_siparisler" : kaynak === "Yemeksepeti" ? "yemeksepeti_siparisler" : "trendyol_siparisler", id);

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);

        if (!snap.exists() || snap.data().kuryeId !== user.uid) throw new Error("Paket size ait degil.");
        if (snap.data().durum !== "Aktif" || snap.data().teslimTalebi) return;

        if (kaynak !== "Trendyol") {
          tx.update(ref, {
            durum: "Teslim Edildi",
            teslimTarihi: serverTimestamp(),
            teslimEden: user.uid
          });
          return;
        }

        tx.update(ref, {
          teslimTalebi: true,
          teslimTalepTarihi: serverTimestamp(),
          teslimTalepEden: user.uid
        });
      });
    } catch {
      setHata("Teslimat kaydedilemedi. Tekrar deneyin.");
    } finally {
      setIslem("");
    }
  }

  if (yukleniyor) {
    return (
      <main className="min-h-screen bg-black text-white flex items-center justify-center">
        Yukleniyor...
      </main>
    );
  }

  if (!user || !yetkili) {
    return (
      <main className="min-h-screen bg-black text-white flex items-center justify-center p-5">
        <div className="w-full max-w-sm bg-zinc-900 border border-zinc-800 rounded-3xl p-8 text-center">
          <h1 className="text-3xl font-black text-orange-500">
            HAK'TAN
          </h1>

          <p className="text-xl font-bold mt-2">KURYE SISTEMI</p>

          <p className="text-zinc-400 mt-4 mb-8">
            Paket servis takip ekrani
          </p>

          {hata && (
            <p className="text-red-400 mb-4">{hata}</p>
          )}

          {!user ? (
            <div className="space-y-3">
              <input
                type="text"
                value={kullaniciAdi}
                onChange={e => setKullaniciAdi(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") kullaniciGiris(); }}
                autoComplete="username"
                placeholder="Kullanici adi"
                className="w-full bg-zinc-800 border border-zinc-700 rounded-xl p-4 text-white outline-none focus:border-orange-500"
              />

              <input
                type="password"
                value={sifre}
                onChange={e => setSifre(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") kullaniciGiris(); }}
                autoComplete="current-password"
                placeholder="Sifre"
                className="w-full bg-zinc-800 border border-zinc-700 rounded-xl p-4 text-white outline-none focus:border-orange-500"
              />

              <button
                onClick={kullaniciGiris}
                disabled={giris}
                className="w-full bg-orange-600 text-white font-bold rounded-xl p-4 disabled:opacity-50"
              >
                {giris ? "Giris yapiliyor..." : "GIRIS YAP"}
              </button>
            </div>
          ) : (
            <>
              <p className="text-red-400 mb-5">
                Bu hesabin kurye yetkisi bulunmuyor.
              </p>

              <button
                onClick={cikis}
                className="w-full bg-zinc-700 rounded-xl p-4"
              >
                Cikis Yap
              </button>
            </>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-black text-white">
      <header className="sticky top-0 z-10 bg-zinc-950 border-b border-zinc-800 p-4">
        <div className="max-w-lg mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-xl font-black text-orange-500">
              HAK'TAN KURYE
            </h1>

            <p className="text-sm text-zinc-400">
              Paket Servis Takip Sistemi
            </p>
          </div>

          <button
            onClick={cikis}
            className="bg-zinc-800 px-4 py-2 rounded-lg text-sm"
          >
            Cikis
          </button>
        </div>
      </header>

      <section className="max-w-lg mx-auto p-3 space-y-2"><BarkodOkuyucu />

        <div className="flex items-center justify-between">
          <span className="text-zinc-400">Uzerimdeki paketler</span>
          <span className="bg-orange-500 text-white font-bold px-4 py-1 rounded-full">
            {siparisler.length}
          </span>
        </div>

        {hata && (
          <div className="bg-red-950 text-red-300 rounded-xl p-4">
            {hata}
          </div>
        )}

        {!hata && siparisler.length === 0 && (
          <div className="text-center bg-zinc-900 rounded-2xl p-10 text-zinc-400">
            Uzerinizde paket yok. Barkod okutun.
          </div>
        )}

        {siparisler.map((s) => (<details key={s.kaynak + "-" + s.id} className="group bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden"><summary className="flex items-center gap-3 p-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden"><span className={"w-1 self-stretch rounded-full " + (s.kaynak === "Trendyol" ? "bg-orange-500" : s.kaynak === "Yemeksepeti" ? "bg-pink-500" : "bg-blue-500")}></span><div className="flex-1 min-w-0"><p className="text-xs text-zinc-400">{s.test ? "TEST" : s.kaynak} · #{s.siparisKodu || "-"}</p><h2 className="font-bold truncate">{s.musteri || "Musteri"}</h2></div><div className="text-right shrink-0"><p className="font-bold text-orange-400">{typeof s.toplamKurus === "number" && Number.isFinite(s.toplamKurus) ? (s.toplamKurus / 100).toLocaleString("tr-TR",{style:"currency",currency:"TRY"}) : "-"}</p><p className="text-xs text-zinc-400">{s.teslimTalebi ? "ISLENIYOR..." : s.teslimHatasi ? "TESLIMAT HATASI" : s.tahsilatKurus === 0 ? "Online / Odendi" : "Tahsilat"}</p></div><span className="text-zinc-400 group-open:rotate-180 transition-transform">&#9662;</span></summary><div className="px-3 pb-3 border-t border-zinc-800"><p className="text-xs text-zinc-500 mt-3">{s.siparisNo}</p>{<div className="mt-4 bg-zinc-800 rounded-xl p-4"><p className="text-orange-500 font-bold mb-2">TESLIMAT ADRESI</p><p className="text-white text-base whitespace-pre-wrap break-words">{s.adres || "Adres bulunamadi"}</p></div>}<div className="mt-4 bg-zinc-800 rounded-xl p-4">
  <p className="text-orange-500 font-bold mb-2">ODEME BILGISI</p>
  <p className="text-zinc-300">{s.odeme === "online" ? "Online Odendi" : s.odeme === "cash" ? "Kapida Nakit" : s.odeme === "card" ? "Kapida POS" : s.odeme || "Kontrol Edin"}</p>
  <p className="text-sm text-zinc-400 mt-3">TAHSIL EDILECEK TUTAR</p>
  <p className={"text-2xl font-black " + (s.tahsilatKurus === 0 ? "text-green-400" : "text-orange-400")}>
    {s.tahsilatKurus === 0 ? "TAHSILAT YOK" : typeof s.tahsilatKurus === "number" && Number.isFinite(s.tahsilatKurus) && s.tahsilatKurus > 0 ? (s.tahsilatKurus / 100).toLocaleString("tr-TR", {style:"currency",currency:"TRY"}) : "PANELDEN KONTROL EDIN"}
  </p>
</div>
{s.not && <div className="mt-3 bg-yellow-950 text-yellow-200 rounded-xl p-3"><b>SIPARIS NOTU:</b> {s.not}</div>}{s.teslimHatasi && !s.teslimTalebi && <p className="text-red-400 mt-3">{s.teslimHatasi}</p>}<div className="grid grid-cols-2 gap-3 mt-5">
              {!s.test && (s.kaynak === "Trendyol" ? /^\d{11}$/.test(s.siparisNo) : /^\+?\d{10,15}$/.test(s.aramaNumarasi)) ? (
                <a
                  href={s.kaynak === "Trendyol" ? "tel:02123653403," + s.siparisNo : "tel:" + s.aramaNumarasi}
                  className="bg-blue-600 rounded-xl py-4 text-center font-bold text-lg"
                >
                  ARA
                </a>
              ) : (
                <button
                  disabled
                  className="bg-zinc-700 rounded-xl py-4 text-zinc-400"
                >
                  ARA
                </button>
              )}

              <button
                onClick={() => teslimEt(s.id, s.kaynak)}
                disabled={!!islem || !!s.teslimTalebi || !!s.test}
                className="bg-green-600 rounded-xl py-4 font-bold text-lg disabled:opacity-50"
              >
                {s.teslimTalebi ? "ISLENIYOR..." : islem === s.id ? "Bekleyin..." : "TESLIM ET"}
              </button>
            </div>
          </div></details>))}
      </section>
    </main>
  );
}



