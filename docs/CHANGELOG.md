# Changelog

## 2.3.0 — elemen baru, labirin, map besar (2026-11-04)

> Orb kedaluwarsa 5 detik (bukan 10).  

### Changed
- **HP 30** (setup 30/40/50). Damage diskala ulang: orb 5, rapid 3, triple 4, Giant +3, laser 8, heal +8, elemen 2-4 + efek. **Maks 5 orb di udara** (rapid 8), orb hilang 5 detik. Kecepatan pemain 200 dan orb 290 menyesuaikan map yang lebih besar.
- **Map lebih besar**: default medium 88 tile (dulu 64), small 64, large 112; HP maksimal 64 tile.
- **Labirin ditulis ulang**: lorong 3-lebar, dinding 2-tebal, satu rute berliku (recursive backtracker) + hanya ~10% jalan pintas, banyak jalan buntu. Titik spawn dipilih berdasarkan jarak jalan kaki, bukan sudut layar. Dites di 5 ukuran × 120 seed.
- **Thunder**: stun 1 detik (1,8 detik kalau basah) + damage 4. Stun dan freeze berbagi kekebalan 1,5 detik setelah selesai.
- Skin kosmetik Shadow → **Darkness**, Poison → **Slime** (profil lama dimigrasi otomatis).

### Added (4 power-up elemen baru, sekali tembak)
- **Frost (es)**: 3 dmg + freeze 2 detik (2,5 detik kalau basah; air berubah jadi es). Beku = tidak bisa bergerak atau menembak, tampil sebagai balok es. Fire mencairkan.
- **Void (kegelapan)**: 3 dmg + teleport target ke titik acak yang bebas, jauh dari target (≥240 px) dan dari penembak (≥160 px). Animasi cincin ungu menyedot/memancar.
- **Slime**: orb lambat (125 px/detik), tidak kedaluwarsa dan tidak memantul, hancur (splat) saat kena tembok atau mage. Efek: 2 dmg + lambat 50% selama 5 detik. Fire membakar slime dari tubuh.
- **Prism (cahaya)**: 3 dmg + confuse 3 detik: arah terbalik (maju jadi mundur, kiri jadi kanan).
- Animasi efek per elemen pada mage yang terkena: balok es retak, bintang + lingkaran cahaya pusing, genangan dan tetesan slime + tubuh penyok, cincin kegelapan, busur listrik, api, basah; plus cincin dan partikel khas saat kena.
- Sound baru: cast Ice/Void/Slime/Prism, freeze, thaw, teleport, goo, splat, confuse.
- Tes e2e 79 skenario (+ frost, void, slime, prism, interaksi), cek autotile pada map yang lebih besar (295.296 sel held-out, cocok 100%).

### Tidak dikerjakan
- **Jebakan beruang** dan **minion robot pengejar yang meledak**: tidak saya buat (alasan di chat). Homing missile dan trap dari permintaan sebelumnya juga tetap tidak ada.

## 2.2.0 — sistem combat (2026-11-04)

### Changed
- **HP 20** (setup: 20/30/40) menggantikan 3 hati. HUD menampilkan bar HP + angka. Tabel damage di `config.js` (`DAMAGE`): orb 4, rapid 2, triple 3, Giant Orb +2, laser 7, elemen 3-4 + efek, heal +6.
- **Laser**: power-up = 3 tembakan (bukan timer), cooldown 0,7 s, lalu power-up hilang.
- **Phase Shift (hantu)**: 10 detik, kebal terhadap SATU serangan pertama, tidak bisa menembak sama sekali. Tembus tembok tetap ada (lihat NOTES).
- **Shield → Mirror Aegis**: memantulkan 3 orb kembali ke penembaknya (kepemilikan orb berpindah), lalu power-up hilang. Laser hanya menghabiskan 1 charge.
- **Swift Boots** ×1,4 (dulu ×1,55), **Rapid** damage 2 dan maks 14 orb (balance).
- **Weapon slot**: laser dan 4 elemen mengisi satu slot senjata; senjata baru menggantikan yang lama. Chip di HUD menampilkan isi slot.
- **Pity power-up**: shuffle bag (semua jenis muncul sekali per siklus, tidak pernah jenis sama berturut-turut) + pity heal (mage ≤35% HP segera ditawari Vital Heart; heart dilewati kalau semua sehat).
- Skin orb di Customize tetap kosmetik; default sekarang Arcane (I) dan Ice (II) supaya tidak tertukar dengan power-up elemen.

### Added
- **4 power-up elemen** (sekali tembak lalu hilang, orb tampil lebih besar + aura + orb melayang di atas kepala saat terisi):
  - Fire: 3 dmg + terbakar 1 HP/detik selama 4 detik (tidak menumpuk). Tidak menyala di target basah (uap).
  - Thunder: 4 dmg + stun 1,2 detik (2 detik kalau target basah). Setelah stun ada kekebalan stun 1,5 detik.
  - Gale: 3 dmg + knockback ±48 px (tertahan tembok).
  - Aqua: 3 dmg + basah 3 detik: tidak bisa menembak tapi bisa jalan. Memadamkan api.
- Animasi status: basah (biru, menggigil, tetesan, genangan), terbakar (api, kedip oranye), stun (bintang berputar, percikan listrik, getar).
- Angka damage melayang, teks status (BURN, STUN, WET, PUSH, REFLECT, BLOCK, PHASED).
- **~35 efek suara baru** (sintesis WebAudio + reverb): tembakan tiap skin, cast tiap elemen, reflect, phase, ignite/burn/steam, stun, wet, knock, langkah kaki, denied, weapon get/end, dan lainnya.
- Tes: e2e 63 skenario, `tests/sfx.test.js` (semua suara yang dipakai kode ada), simulasi pity 400 draw.

### Tidak dikerjakan di rilis ini
- **Homing missile** dan **trap**: dihentikan di tengah penulisan oleh sistem pengaman, jadi dikeluarkan dulu. Config/art/audio untuk keduanya sudah dibuang agar tidak ada kode mati.

## 2.1.0 — revisi (2026-11-03)

### Changed
- **Laser**: lurus, berhenti di tembok pertama atau mage pertama di jalurnya. **Tidak memantul lagi** (jadi juga tidak bisa melukai pemakainya). Desain baru: glow 5 lapis, pulsa energi bergerak di sepanjang sinar, muzzle flash, cincin impact, partikel; berwarna sesuai elemen, elemen Lightning bergerigi. Garis bidik tipis menunjukkan arah sinar + ring "siap" saat cooldown selesai.
- **Durasi buff power-up 20 s → 10 s** (power-up di map tetap hilang setelah 10 s). Teks bantuan membaca durasi dari config.
- **Umur peluru 20 s → 10 s**, berkedip 1,2 s terakhir sebelum hilang. Peluru yang hilang mengembalikan "ammo".
- **Chambers & Caverns**: sekarang selalu punya loop (pulau tembok yang bisa dikelilingi) sehingga tidak ada jalur satu arah. Dites 120 seed × 5 ukuran: min 2 loop, 0 fallback. Generator juga menutup bintik void kecil dan memaksa batas tepi (floor tidak boleh menyentuh tepi layar / strip HUD).

### Added
- **Indikator peluru/mana**: deret titik di HUD ("7/10", berwarna sesuai elemen) + titik kecil di bawah karakter. Saat buff laser aktif diganti bar pengisian laser ("CHARGING"/"LASER READY").
- **10 elemen spell** (kosmetik, tidak mengubah damage/kecepatan/hitbox): Arcane, Fire, Water, Wind, Lightning, Earth, Ice, Shadow, Light, Poison. Sprite peluru 4 frame animasi menghadap arah tembak, trail partikel, percikan pantul, ledakan kena, dan warna laser per elemen. Dipilih per mage di Customize (ada preview animasi). Semua digambar lewat kode (tidak ada file gambar baru).
- `tests/mapgen.test.js` (loop, konektivitas, batas tepi), tes e2e baru untuk laser lurus, TTL, ammo HUD, durasi buff, 10 elemen, picker elemen. Total 41 skenario e2e.

### Fixed
- Cave: persegi "room" bisa keluar batas dan menyentuh tepi layar.

## 2.0.0 — rewrite (2026-11-03)

### Fixed (bug dari v1, semua punya root cause terverifikasi, lihat NOTES.md)
- **Self-damage**: peluru dibuat di tengah badan penembak + tidak ada cek pemilik. Sekarang peluru spawn di ujung laras + jeda aman 180 ms untuk pemiliknya. Setelah memantul tetap bisa kena pemilik (mekanik asli TankTrouble). Tes: 0/16 self-hit di area terbuka (8 arah × diam/jalan).
- **Map kegedean / harus zoom 50%**: canvas 1400×1400 fixed tanpa scaling. Sekarang ukuran map dihitung dari rasio layar dan di-fit penuh (laptop & HP landscape).
- **Lag awal**: generate tile 680 ms → 8–49 ms (map di-bake ke 1 bitmap, autotile 1 pass, tidak ada ~3900 sprite).
- Enter saat animasi mati → crash `reading 'cache'`. Sekarang alur ronde berbasis state machine.
- Map degenerate (110 tile lantai, kedua pemain spawn di titik yang sama). Generator sekarang memvalidasi: lantai ≥ 28%, spawn terhubung dan berjarak minimum, retry otomatis.
- Dua pemain mati di frame yang sama → skor ganda. Sekarang jadi DRAW.
- Animasi/fire-rate tergantung refresh rate (144 Hz = 2.4× lebih cepat, 1 ketukan = 2 peluru). Sekarang semua berbasis waktu, edge-detect input sendiri.
- MQTT: `SHOOT` menghentikan gerak; state nyangkut saat koneksi putus. Sekarang diperbaiki; Paho tidak lagi di-load dua kali.
- Pixel art blur (antialias on) → crisp (`image-rendering: pixelated`, antialias off).

### Added
- Power-up (8 jenis), mode vs Bot, kontrol sentuh, 4 gaya map, 7 tema, kustomisasi karakter (warna + aksesori + nama), UI menu/setup/settings/how-to/pause/hasil, HUD overlay, FX (partikel, screen shake, obor, ambient per tema), SFX WebAudio, penyimpanan pengaturan.
- Tes e2e headless (31 skenario), tool derivasi + verifikasi autotile, tool inline asset.

### Changed
- Engine: Phaser 2.0.3 + Arcade → Phaser CE 2.20 (build no-physics, hanya render) + fisika grid sendiri.
- `main.js` 1981 baris → modul kecil di `js/`. Semua konstanta di `js/config.js`.
- Asset dibaca dari data inline → jalan dari `file://`.

### Removed
- Arcade physics, ~3900 sprite tile per map, loader PNG satu-satu, Paho via CDN.
- Asset tak terpakai tetap ada di `assets/` (tidak dihapus): ad, blueTank, redTank, body-bg, highlight-bg, hr, midlebrickwall, cornerkananatas, cornerkiriatas.
