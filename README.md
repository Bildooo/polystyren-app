# Evidence Drceného Polystyrenu

Webová aplikace pro evidenci skladových zásob a prodeje drceného polystyrenu v objemech 0,5 m³ (pytlích).

## 🚀 Živá aplikace (GitHub Pages)
👉 **[https://bildooo.github.io/polystyren-app/](https://bildooo.github.io/polystyren-app/)**

## 👥 Uživatelé a přihlášení

Přihlášení používá jméno a PIN. PINy jsou ověřovány serverově a nejsou součástí klientského kódu.

| Jméno | Role | Oprávnění |
| :--- | :--- | :--- |
| **Robert**, **Martin**, **TomášP** | Prodejce | Potvrzování dodávek, převody zásob, evidence prodejů a tržeb |
| **Tomáš** | Skladník | Správa velkého skladu, odesílání pytlů prodejcům a přímé naskladňování |
| **Petr** | Administrátor | Globální přehled, úprava ceny, správa pokladních knih a dat |

Sdílená data jsou uložena v Supabase. Skladník Tomáš na přehledu vidí celkový počet pytlů v systému a součet všech pokladen, bez detailů jednotlivých pokladen. Při prvním přihlášení administrátora lze potvrdit import starších dat uložených v prohlížeči.

## 💰 Pravidla a fungování
1. **Velký sklad (Tomáš)**: Skladník Tomáš má vlastní velký sklad, kam může pytle naskladňovat, odebírat je a odesílat z něj zásoby jednotlivým prodejcům (Robert, Martin, TomášP). Případně může přidat pytle prodejci i přímo.
2. **Potvrzení příjmu**: Prodejce vidí novou dodávku a musí ji v sekci Přehled **potvrdit** (nebo zamítnout). Pokud odmítne dodávku z velkého skladu, pytle se automaticky vrátí zpět na velký sklad.
3. **Převody mezi prodejci**: Prodejci si mohou navzájem posílat pytle ze svého skladu. Po odeslání se pytle odečtou odesílateli a příjemce musí převzetí zásilky **potvrdit** (při zamítnutí či zrušení se pytle vrátí odesílateli).
4. **Prodej**: Prodejce může pytle ze svého skladu prodat. Za každý prodaný pytel přibude do kasy aktuální cena za pytel (výchozí **596 Kč**), zadává se datum, počet kusů, volitelná **poznámka**, případná **doprava (Kč)** a příznak **Potřebuje doklad** (bez připočtení DPH navíc).
5. **Administrátor (Petr)** vidí souhrnné statistiky, tržby, převody a stav všech skladů, může upravit cenu za pytel a vymazat pokladní knihu každého prodejce.
