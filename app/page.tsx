"use client";

import { useEffect, useState } from "react";
import {
  GoogleAuthProvider,
  signInWithPopup,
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

type Siparis = {
  id: string;
  musteri?: string;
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

    const q = query(
      collection(db, "trendyol_siparisler"),
      where("durum", "==", "Aktif")
    );

    return onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          ...d.data(),
          id: d.id
        })) as Siparis[];

        list.sort((a, b) =>
          String(b.siparisNo).localeCompare(
            String(a.siparisNo),
            undefined,
            { numeric: true }
          )
        );

        setSiparisler(list);
        setHata("");
      },
      () => {
        setSiparisler([]);
        setHata("Siparisler alinamadi.");
      }
    );
  }, [user, yetkili]);

  async function googleGiris() {
    setGiris(true);
    setHata("");

    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch {
      setHata("Google girisi basarisiz.");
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

  async function teslimEt(id: string) {
    if (!user || !yetkili || islem) return;

    if (!window.confirm("Siparis teslim edildi mi?")) return;

    setIslem(id);
    setHata("");

    try {
      const ref = doc(db, "trendyol_siparisler", id);

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);

        if (!snap.exists()) return;
        if (snap.data().durum !== "Aktif" || snap.data().teslimTalebi) return;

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
            Trendyol siparis takip ekrani
          </p>

          {hata && (
            <p className="text-red-400 mb-4">{hata}</p>
          )}

          {!user ? (
            <button
              onClick={googleGiris}
              disabled={giris}
              className="w-full bg-white text-black font-bold rounded-xl p-4 disabled:opacity-50"
            >
              {giris ? "Giris yapiliyor..." : "Google ile Giris Yap"}
            </button>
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
              Trendyol Siparisleri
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

      <section className="max-w-lg mx-auto p-4 space-y-4">

        <div className="flex items-center justify-between">
          <span className="text-zinc-400">Aktif siparisler</span>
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
            Aktif siparis bulunmuyor.
          </div>
        )}

        {siparisler.map((s) => (
          <div
            key={s.id}
            className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5"
          >
            <div className="flex justify-between items-center">
              <span className="text-orange-500 text-3xl font-black">
                #{s.siparisKodu || "-"}
              </span>

              <span className="text-zinc-400 text-xs">
                {s.test ? "TEST" : "TRENDYOL"}
              </span>
            </div>

            <h2 className="text-lg font-bold mt-3">
              {s.musteri || "Trendyol Musterisi"}
            </h2>

            <p className="text-zinc-500 text-sm mt-1">
              {s.siparisNo}
            </p>

            {s.teslimHatasi && !s.teslimTalebi && <p className="text-red-400 mt-3">{s.teslimHatasi}</p>}<div className="grid grid-cols-2 gap-3 mt-5">
              {!s.test && /^\d{11}$/.test(s.siparisNo) ? (
                <a
                  href={"tel:02123653403," + s.siparisNo}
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
                onClick={() => teslimEt(s.id)}
                disabled={!!islem || !!s.teslimTalebi || !!s.test}
                className="bg-green-600 rounded-xl py-4 font-bold text-lg disabled:opacity-50"
              >
                {s.teslimTalebi ? "ISLENIYOR..." : islem === s.id ? "Bekleyin..." : "TESLIM ET"}
              </button>
            </div>
          </div>
        ))}
      </section>
    </main>
  );
}

