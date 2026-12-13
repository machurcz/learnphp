# Přehraj

Přehrávač videí a MP3 z Google Drive pro iPhone. Otevři ho v Safari a přes Sdílet → Přidat na plochu se chová jako aplikace.

Dokud není připojený Disk, hraje ukázky a soubor nasdílený odkazem. Vlastní knihovna potřebuje v Google Cloud OAuth klienta (web) s Drive API a oprávněním `drive.readonly`. Do tajemství aplikace patří `GOOGLE_CLIENT_ID` a `GOOGLE_CLIENT_SECRET`. Přesměrovací adresa je `/api/auth/callback` a aplikace ji ukáže. U neověřené aplikace Google pustí jen testovací účty.

```bash
npm install
npm run dev
npm test
```

Na iPhonu jdou přehrát MP4, MOV, MP3, M4A, AAC a WAV. WebM, MKV a FLAC Safari nepustí.
