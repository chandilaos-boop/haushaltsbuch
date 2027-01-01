export type CustomLogoId =
  | "ulenspiegel"
  | "land-hessen"
  | "qick"
  | "paypal"
  | "solo"
  | "asia-loop"
  | "crunchy-kebab"
  | "kassel-huskies"
  | "cursor"
  | "claude"
  | "gemini"
  | "amazon-prime"
  | "youtube"
  | "studierendenwerk-kassel"
  | "kfw"
  | "hphv"
  | "stadt-kassel"
  | "dartson"
  | "huk24"
  | "wgv"
  | "grokbot";

export const CUSTOM_LOGO_PATHS: Record<
  CustomLogoId,
  { src: string; fit: "cover" | "contain" }
> = {
  ulenspiegel: { src: "/logos/ulenspiegel.png", fit: "contain" },
  "land-hessen": { src: "/logos/land-hessen.png", fit: "contain" },
  qick: { src: "/logos/qick.png", fit: "cover" },
  paypal: { src: "/logos/paypal.png", fit: "contain" },
  solo: { src: "/logos/solo.png", fit: "cover" },
  "asia-loop": { src: "/logos/asia-loop.png", fit: "contain" },
  "crunchy-kebab": { src: "/logos/crunchy-kebab.png", fit: "cover" },
  "kassel-huskies": { src: "/logos/kassel-huskies.png", fit: "contain" },
  cursor: { src: "/logos/cursor.png", fit: "contain" },
  grokbot: { src: "/logos/grokbot.png", fit: "cover" },
  claude: { src: "/logos/claude.png", fit: "contain" },
  gemini: { src: "/logos/gemini.svg", fit: "cover" },
  "amazon-prime": { src: "/logos/amazon-prime.svg", fit: "cover" },
  youtube: { src: "/logos/youtube.svg", fit: "cover" },
  "studierendenwerk-kassel": {
    src: "/logos/studierendenwerk-kassel.png",
    fit: "contain",
  },
  kfw: { src: "/logos/kfw.png", fit: "contain" },
  hphv: { src: "/logos/hphv.png", fit: "contain" },
  "stadt-kassel": { src: "/logos/stadt-kassel.png", fit: "contain" },
  dartson: { src: "/logos/dartson.png", fit: "cover" },
  huk24: { src: "/logos/huk24.png", fit: "contain" },
  wgv: { src: "/logos/wgv.png", fit: "cover" },
};

export interface MerchantBrandMatch {
  brand: string;
  domain?: string;
  /** Built-in custom logo identifier (e.g. for local places or custom-supplied brand logos). */
  customIcon?: CustomLogoId;
  /** Optional background color behind the logo for contrast (defaults to white). */
  bgColor?: string;
}

interface BrandRule {
  brand: string;
  domain?: string;
  customIcon?: CustomLogoId;
  patterns: string[];
  bgColor?: string;
}

/**
 * Kuratierte Markenliste (Schwerpunkt DACH + internationale Online-Dienste).
 * Längster Pattern-Treffer gewinnt, sodass z. B. "amazon prime" vor "amazon" matcht.
 */
const BRAND_RULES: BrandRule[] = [
  // --- Supermärkte & Lebensmittel ---
  {
    brand: "EDEKA",
    domain: "edeka.de",
    patterns: [
      "edeka",
      "e center",
      "ecenter",
      "e-center",
      "marktkauf",
      "nahkauf",
      "nah-kauf",
      "nah kauf",
      "berszinsk",
    ],
  },
  { brand: "REWE", domain: "rewe.de", patterns: ["rewe"] },
  { brand: "ALDI", domain: "aldi-nord.de", patterns: ["aldi", "aldi nord", "aldi sued", "aldi süd"] },
  { brand: "Lidl", domain: "lidl.de", patterns: ["lidl"] },
  { brand: "Kaufland", domain: "kaufland.de", patterns: ["kaufland"] },
  { brand: "Netto", domain: "netto-online.de", patterns: ["netto marken", "netto"] },
  { brand: "PENNY", domain: "penny.de", patterns: ["penny"] },
  { brand: "tegut", domain: "tegut.com", patterns: ["tegut"] },
  { brand: "Alnatura", domain: "alnatura.de", patterns: ["alnatura"] },
  { brand: "Denns BioMarkt", domain: "biomarkt.de", patterns: ["denns", "denn's", "biomarkt"] },
  { brand: "Globus", domain: "globus.de", patterns: ["globus"] },
  { brand: "METRO", domain: "metro.de", patterns: ["metro cash", "metro deutschland"] },
  { brand: "Picnic", domain: "picnic.app", patterns: ["picnic"] },
  { brand: "Flink", domain: "goflink.com", patterns: ["flink"] },
  { brand: "HelloFresh", domain: "hellofresh.de", patterns: ["hellofresh", "hello fresh"] },
  { brand: "Koro", domain: "korodrogerie.de", patterns: ["koro drogerie", "korodrogerie"] },

  // --- Drogerie & Beauty ---
  { brand: "dm", domain: "dm.de", patterns: ["dm-drogerie", "dm drogerie", "dm filial", "dm markt", "dm"] },
  { brand: "Rossmann", domain: "rossmann.de", patterns: ["rossmann"] },
  { brand: "Müller", domain: "mueller.de", patterns: ["mueller drogerie", "müller drogerie", "mueller.de"] },
  { brand: "Douglas", domain: "douglas.de", patterns: ["douglas"] },
  { brand: "Rituals", domain: "rituals.com", patterns: ["rituals"] },
  { brand: "Shop Apotheke", domain: "shop-apotheke.com", patterns: ["shop apotheke", "shop-apotheke"] },
  { brand: "DocMorris", domain: "docmorris.de", patterns: ["docmorris"] },

  // --- Möbel, Baumarkt & Haushalt ---
  { brand: "IKEA", domain: "ikea.com", patterns: ["ikea"], bgColor: "#0058a3" },
  { brand: "Bauhaus", domain: "bauhaus.info", patterns: ["bauhaus"] },
  { brand: "OBI", domain: "obi.de", patterns: ["obi baumarkt", "obi heimwerker", "obi markt", "obi "] },
  { brand: "HORNBACH", domain: "hornbach.de", patterns: ["hornbach"] },
  { brand: "toom", domain: "toom.de", patterns: ["toom"] },
  { brand: "hagebau", domain: "hagebau.de", patterns: ["hagebau", "hagebaumarkt"] },
  { brand: "XXXLutz", domain: "xxxlutz.de", patterns: ["xxxlutz"] },
  { brand: "POCO", domain: "poco.de", patterns: ["poco einrichtung", "poco domäne"] },
  { brand: "ROLLER", domain: "roller.de", patterns: ["roller moebel", "roller möbel"] },
  { brand: "JYSK", domain: "jysk.de", patterns: ["jysk", "dänisches bettenlager"] },
  { brand: "DEPOT", domain: "depot-online.de", patterns: ["depot"] },
  { brand: "Action", domain: "action.com", patterns: ["action deutschland", "action markt", "action "] },
  { brand: "Tchibo", domain: "tchibo.de", patterns: ["tchibo"] },
  { brand: "TEDi", domain: "tedi.com", patterns: ["tedi"] },
  { brand: "Woolworth", domain: "woolworth.de", patterns: ["woolworth"] },

  // --- Tech, Cloud, KI & Abos ---
  { brand: "Apple", domain: "apple.com", patterns: ["apple", "itunes", "app store", "icloud"] },
  { brand: "YouTube", customIcon: "youtube", patterns: ["youtube", "youtube premium", "youtube music"], bgColor: "#ffffff" },
  { brand: "Gemini", customIcon: "gemini", patterns: ["gemini", "google ai pro", "google one"], bgColor: "#ffffff" },
  { brand: "Google", domain: "google.com", patterns: ["google", "g.co"] },
  { brand: "Microsoft", domain: "microsoft.com", patterns: ["microsoft", "xbox", "office 365", "msft"] },
  { brand: "OpenAI", domain: "openai.com", patterns: ["openai", "chatgpt"] },
  { brand: "Claude", customIcon: "claude", patterns: ["anthropic", "claude.ai", "claude pro", "claude"], bgColor: "#ffffff" },
  { brand: "Cursor", customIcon: "cursor", patterns: ["cursor", "cursor.sh", "cursor.com", "anysphere"], bgColor: "#ffffff" },
  { brand: "Grokbot", customIcon: "grokbot", patterns: ["grokbot"], bgColor: "#111111" },
  { brand: "DartsOn", customIcon: "dartson", patterns: ["dartson", "darts on", "dart app", "dart-app", "dartapp", "darts", "dart"], bgColor: "#ef4444" },
  { brand: "HPhV", customIcon: "hphv", patterns: ["hphv", "philologenverband", "mitgliedschaft hphv"], bgColor: "#ffffff" },
  { brand: "GoodNotes", domain: "goodnotes.com", patterns: ["goodnotes"] },
  { brand: "Classroomscreen", domain: "classroomscreen.com", patterns: ["classroomscreen"] },
  { brand: "Posteo", domain: "posteo.de", patterns: ["posteo"] },
  { brand: "Netflix", domain: "netflix.com", patterns: ["netflix"] },
  { brand: "Spotify", domain: "spotify.com", patterns: ["spotify"] },
  { brand: "Disney+", domain: "disneyplus.com", patterns: ["disney+", "disney plus", "disneyplus"] },
  { brand: "Amazon Prime", customIcon: "amazon-prime", patterns: ["amazon prime", "prime video"], bgColor: "#00a8e1" },
  { brand: "Amazon", domain: "amazon.de", patterns: ["amazon", "amzn"] },
  { brand: "Adobe", domain: "adobe.com", patterns: ["adobe"] },
  { brand: "GitHub", domain: "github.com", patterns: ["github"] },
  { brand: "Vercel", domain: "vercel.com", patterns: ["vercel"] },
  { brand: "Netlify", domain: "netlify.com", patterns: ["netlify"] },
  { brand: "Wispr Flow", domain: "wisprflow.ai", patterns: ["wispr", "wispr flow", "wisprflow"] },
  { brand: "Cloudflare", domain: "cloudflare.com", patterns: ["cloudflare"] },
  { brand: "Hetzner", domain: "hetzner.com", patterns: ["hetzner"] },
  { brand: "IONOS", domain: "ionos.de", patterns: ["ionos", "1&1 ionos"] },
  { brand: "STRATO", domain: "strato.de", patterns: ["strato"] },
  { brand: "Notion", domain: "notion.so", patterns: ["notion"] },
  { brand: "Obsidian", domain: "obsidian.md", patterns: ["obsidian"] },
  { brand: "Todoist", domain: "todoist.com", patterns: ["todoist", "doist"] },
  { brand: "Dropbox", domain: "dropbox.com", patterns: ["dropbox"] },
  { brand: "1Password", domain: "1password.com", patterns: ["1password"] },
  { brand: "NordVPN", domain: "nordvpn.com", patterns: ["nordvpn"] },
  { brand: "Figma", domain: "figma.com", patterns: ["figma"] },
  { brand: "Slack", domain: "slack.com", patterns: ["slack"] },
  { brand: "Zoom", domain: "zoom.us", patterns: ["zoom.us", "zoom video"] },
  { brand: "DAZN", domain: "dazn.com", patterns: ["dazn"] },
  { brand: "Sky", domain: "sky.de", patterns: ["sky deutschland", "wow tv", "sky ticket"] },
  { brand: "RTL+", domain: "plus.rtl.de", patterns: ["rtl+", "rtl plus"] },
  { brand: "Joyn", domain: "joyn.de", patterns: ["joyn"] },
  { brand: "Steam", domain: "steampowered.com", patterns: ["steam", "valve"] },
  { brand: "PlayStation", domain: "playstation.com", patterns: ["playstation", "sony interactive"] },
  { brand: "Nintendo", domain: "nintendo.de", patterns: ["nintendo"] },
  { brand: "Patreon", domain: "patreon.com", patterns: ["patreon"] },
  { brand: "Substack", domain: "substack.com", patterns: ["substack"] },
  { brand: "Audible", domain: "audible.de", patterns: ["audible"] },
  { brand: "Blinkist", domain: "blinkist.com", patterns: ["blinkist"] },
  { brand: "Duolingo", domain: "duolingo.com", patterns: ["duolingo"] },
  { brand: "Strava", domain: "strava.com", patterns: ["strava"] },
  { brand: "Komoot", domain: "komoot.de", patterns: ["komoot"] },
  { brand: "Zwift", domain: "zwift.com", patterns: ["zwift"] },

  // --- Telekommunikation & Internet ---
  { brand: "Telekom", domain: "telekom.de", patterns: ["telekom", "t-mobile", "t mobile"] },
  { brand: "Vodafone", domain: "vodafone.de", patterns: ["vodafone"] },
  { brand: "O2", domain: "o2online.de", patterns: ["telefonica", "telefónica", "o2 germany", "o2online"] },
  { brand: "congstar", domain: "congstar.de", patterns: ["congstar"] },
  { brand: "fraenk", domain: "fraenk.de", patterns: ["fraenk"] },
  { brand: "1&1", domain: "1und1.de", patterns: ["1&1", "1und1"] },
  { brand: "freenet", domain: "freenet.de", patterns: ["freenet", "mobilcom", "klarmobil"] },
  { brand: "SIMon mobile", domain: "simonmobile.de", patterns: ["simon mobile"] },

  // --- Mobilität, Tanken & Reisen ---
  { brand: "Deutsche Bahn", domain: "bahn.de", patterns: ["deutsche bahn", "db vertrieb", "db fernverkehr", "db regio", "bahn.de", "bahncard", "bahncard 25", "bahncard 50"] },
  { brand: "Aral", domain: "aral.de", patterns: ["aral"] },
  { brand: "Shell", domain: "shell.de", patterns: ["shell"] },
  { brand: "Esso", domain: "esso.de", patterns: ["esso"] },
  { brand: "TotalEnergies", domain: "totalenergies.de", patterns: ["totalenergies", "total station", "total tankstelle"] },
  { brand: "JET", domain: "jet-tankstellen.de", patterns: ["jet tankstelle", "jet-tankstelle"] },
  { brand: "HEM", domain: "hem-tankstelle.de", patterns: ["hem tankstelle", "hem-tankstelle"] },
  { brand: "EnBW", domain: "enbw.com", patterns: ["enbw"] },
  { brand: "Tesla", domain: "tesla.com", patterns: ["tesla"] },
  { brand: "Uber", domain: "uber.com", patterns: ["uber", "uber eats"] },
  { brand: "Bolt", domain: "bolt.eu", patterns: ["bolt"] },
  { brand: "FREE NOW", domain: "free-now.com", patterns: ["free now", "freenow"] },
  { brand: "FlixBus", domain: "flixbus.de", patterns: ["flixbus", "flixtrain", "flix mobility"] },
  { brand: "SIXT", domain: "sixt.de", patterns: ["sixt"] },
  { brand: "MILES", domain: "miles-mobility.com", patterns: ["miles mobility"] },
  { brand: "Lufthansa", domain: "lufthansa.com", patterns: ["lufthansa"] },
  { brand: "Eurowings", domain: "eurowings.com", patterns: ["eurowings"] },
  { brand: "Ryanair", domain: "ryanair.com", patterns: ["ryanair"] },
  { brand: "Booking.com", domain: "booking.com", patterns: ["booking.com", "booking com"] },
  { brand: "Airbnb", domain: "airbnb.de", patterns: ["airbnb"] },
  { brand: "ADAC", domain: "adac.de", patterns: ["adac"] },
  { brand: "TIER", domain: "tier.app", patterns: ["tier mobility"] },
  { brand: "Lime", domain: "li.me", patterns: ["lime"] },
  { brand: "Qick", customIcon: "qick", patterns: ["qick", "quick scooter", "quick roller"], bgColor: "#ffff00" },
  { brand: "KVG Kassel", domain: "kvg.de", patterns: ["kvg", "kasseler verkehrs", "kassel verk", "nvv"] },

  // --- Essen, Cafés & Lieferdienste ---
  { brand: "Lieferando", domain: "lieferando.de", patterns: ["lieferando", "takeaway.com"] },
  { brand: "Wolt", domain: "wolt.com", patterns: ["wolt"] },
  { brand: "McDonald's", domain: "mcdonalds.de", patterns: ["mcdonald", "mc donald"] },
  { brand: "Burger King", domain: "burgerking.de", patterns: ["burger king", "burgerking"] },
  { brand: "Starbucks", domain: "starbucks.de", patterns: ["starbucks"] },
  { brand: "Subway", domain: "subway.com", patterns: ["subway"] },
  { brand: "KFC", domain: "kfc.de", patterns: ["kfc", "kentucky fried"] },
  { brand: "Domino's", domain: "dominos.de", patterns: ["domino's", "dominos"] },
  { brand: "L'Osteria", domain: "losteria.net", patterns: ["l'osteria", "losteria"] },
  { brand: "Vapiano", domain: "vapiano.de", patterns: ["vapiano"] },
  { brand: "NORDSEE", domain: "nordsee.com", patterns: ["nordsee"] },
  { brand: "BackWerk", domain: "back-werk.de", patterns: ["backwerk", "back-werk"] },
  { brand: "Kamps", domain: "kamps.de", patterns: ["kamps"] },
  { brand: "dean&david", domain: "deananddavid.com", patterns: ["dean&david", "dean and david"] },
  { brand: "Hans im Glück", domain: "hansimglueck-burgergrill.de", patterns: ["hans im glück", "hans im glueck"] },
  { brand: "Too Good To Go", domain: "toogoodtogo.com", patterns: ["too good to go", "toogoodtogo"] },
  { brand: "Ulenspiegel", customIcon: "ulenspiegel", patterns: ["ulenspiegel", "eulenspiegel"], bgColor: "#ffffff" },
  { brand: "SOLO", customIcon: "solo", patterns: ["solo pizzeria", "pizzeria solo", "solo biologica", "solo"], bgColor: "#044343" },
  { brand: "Asia Loop", customIcon: "asia-loop", patterns: ["asia loop", "asialoop"], bgColor: "#ffffff" },
  { brand: "Crunchy Kebab", customIcon: "crunchy-kebab", patterns: ["crunchy kebab", "fatma bavli", "bavli"], bgColor: "#111111" },

  // --- Shopping, Elektronik & Mode ---
  { brand: "Zalando", domain: "zalando.de", patterns: ["zalando"] },
  { brand: "OTTO", domain: "otto.de", patterns: ["otto gmbh", "otto.de", "otto versand"] },
  { brand: "ABOUT YOU", domain: "aboutyou.de", patterns: ["about you", "aboutyou"] },
  { brand: "H&M", domain: "hm.com", patterns: ["h&m", "hennes & mauritz", "h & m"] },
  { brand: "ZARA", domain: "zara.com", patterns: ["zara"] },
  { brand: "UNIQLO", domain: "uniqlo.com", patterns: ["uniqlo"] },
  { brand: "Nike", domain: "nike.com", patterns: ["nike"] },
  { brand: "adidas", domain: "adidas.de", patterns: ["adidas"] },
  { brand: "Decathlon", domain: "decathlon.de", patterns: ["decathlon"] },
  { brand: "Peek & Cloppenburg", domain: "peek-cloppenburg.de", patterns: ["peek & cloppenburg", "peek und cloppenburg"] },
  { brand: "C&A", domain: "c-and-a.com", patterns: ["c&a", "c & a"] },
  { brand: "MediaMarkt", domain: "mediamarkt.de", patterns: ["mediamarkt", "media markt"] },
  { brand: "SATURN", domain: "saturn.de", patterns: ["saturn"] },
  { brand: "Cyberport", domain: "cyberport.de", patterns: ["cyberport"] },
  { brand: "Notebooksbilliger", domain: "notebooksbilliger.de", patterns: ["notebooksbilliger"] },
  { brand: "ALTERNATE", domain: "alternate.de", patterns: ["alternate"] },
  { brand: "Mindfactory", domain: "mindfactory.de", patterns: ["mindfactory"] },
  { brand: "Thalia", domain: "thalia.de", patterns: ["thalia"] },
  { brand: "Hugendubel", domain: "hugendubel.de", patterns: ["hugendubel"] },
  { brand: "eBay", domain: "ebay.de", patterns: ["ebay"] },
  { brand: "Kleinanzeigen", domain: "kleinanzeigen.de", patterns: ["kleinanzeigen"] },
  { brand: "Etsy", domain: "etsy.com", patterns: ["etsy"] },
  { brand: "Temu", domain: "temu.com", patterns: ["temu"] },
  { brand: "SHEIN", domain: "shein.com", patterns: ["shein"] },
  { brand: "Bike24", domain: "bike24.de", patterns: ["bike24"] },
  { brand: "Bike-Components", domain: "bike-components.de", patterns: ["bike-components", "bike components"] },
  { brand: "Rose Bikes", domain: "rosebikes.de", patterns: ["rose bikes", "rosebikes"] },
  { brand: "Canyon", domain: "canyon.com", patterns: ["canyon bicycles", "canyon.com"] },
  { brand: "Fressnapf", domain: "fressnapf.de", patterns: ["fressnapf"] },
  { brand: "Zooplus", domain: "zooplus.de", patterns: ["zooplus"] },

  // --- Banken, Finanzen & Versicherungen ---
  { brand: "Trade Republic", domain: "traderepublic.com", patterns: ["trade republic", "traderepublic", "sparplan"] },
  { brand: "N26", domain: "n26.com", patterns: ["n26"] },
  { brand: "comdirect", domain: "comdirect.de", patterns: ["comdirect"] },
  { brand: "PayPal", customIcon: "paypal", patterns: ["paypal", "pay pal", "pp.", "pp *"], bgColor: "#ffffff" },
  { brand: "Klarna", domain: "klarna.com", patterns: ["klarna"] },
  { brand: "Sparkasse", domain: "sparkasse.de", patterns: ["sparkasse"] },
  { brand: "ING", domain: "ing.de", patterns: ["ing-diba", "ing diba"] },
  { brand: "DKB", domain: "dkb.de", patterns: ["dkb", "deutsche kreditbank"] },
  { brand: "Scalable Capital", domain: "scalable.capital", patterns: ["scalable capital"] },
  { brand: "Allianz", domain: "allianz.de", patterns: ["allianz"] },
  { brand: "HUK24", customIcon: "huk24", patterns: ["huk24", "huk 24", "haftpflicht", "hausrat"], bgColor: "#ffffff" },
  { brand: "HUK-COBURG", domain: "huk.de", patterns: ["huk-coburg", "huk coburg"] },
  { brand: "WGV", customIcon: "wgv", patterns: ["wgv", "kfz-haftpflicht", "kfz haftpflicht"], bgColor: "#008080" },
  { brand: "Debeka", domain: "debeka.de", patterns: ["debeka"] },
  { brand: "hepster", domain: "hepster.com", patterns: ["hepster", "moinsure", "fahrrad-schutzbrief", "fahrradschutzbrief"] },
  { brand: "ACE", domain: "ace.de", patterns: ["ace auto club", "ace"] },
  { brand: "ERGO", domain: "ergo.de", patterns: ["ergo versicherung", "ergo direkt"] },
  { brand: "CHECK24", domain: "check24.de", patterns: ["check24"] },
  { brand: "Techniker Krankenkasse", domain: "tk.de", patterns: ["techniker krankenkasse"] },
  { brand: "AOK", domain: "aok.de", patterns: ["aok "] },
  { brand: "BARMER", domain: "barmer.de", patterns: ["barmer"] },

  // --- Fitness, Sport, Kultur & Bildung ---
  { brand: "Wellhub", domain: "wellhub.com", patterns: ["wellhub", "gympass"] },
  {
    brand: "EC Kassel Huskies",
    customIcon: "kassel-huskies",
    patterns: [
      "kassel huskies",
      "ec kassel",
      "huskies",
      "nordhessen arena",
      "probonio arena",
      "probonio",
    ],
    bgColor: "#ffffff",
  },
  {
    brand: "KfW",
    customIcon: "kfw",
    patterns: [
      "kfw",
      "kfw studienkredit",
      "kreditanstalt fuer wiederaufbau",
      "kreditanstalt für wiederaufbau",
    ],
    bgColor: "#ffffff",
  },
  { brand: "Studierendenwerk Kassel", customIcon: "studierendenwerk-kassel", patterns: ["studierendenwerk", "studierendenwerk kassel", "studierendenwerk darlehen"], bgColor: "#ffffff" },
  { brand: "Stadt Kassel", customIcon: "stadt-kassel", patterns: ["stadtbibliothek", "stadt kassel"], bgColor: "#ffffff" },
  { brand: "Universität Kassel", domain: "uni-kassel.de", patterns: ["universität kassel", "universitaet kassel", "uni kassel", "uni-kassel", "hochschulsport"] },
  { brand: "McFIT", domain: "mcfit.com", patterns: ["mcfit", "rsg group"] },
  { brand: "FitX", domain: "fitx.de", patterns: ["fitx"] },
  { brand: "Urban Sports Club", domain: "urbansportsclub.com", patterns: ["urban sports", "urbansportsclub"] },
  { brand: "Fitness First", domain: "fitnessfirst.de", patterns: ["fitness first", "fitnessfirst"] },
  { brand: "clever fit", domain: "clever-fit.com", patterns: ["clever fit", "clever-fit"] },
  { brand: "John Reed", domain: "johnreed.fitness", patterns: ["john reed"] },

  // --- Post, Versand & Energie ---
  { brand: "DHL", domain: "dhl.de", patterns: ["dhl", "deutsche post"] },
  { brand: "Hermes", domain: "myhermes.de", patterns: ["hermes"] },
  { brand: "DPD", domain: "dpd.com", patterns: ["dpd "] },
  { brand: "UPS", domain: "ups.com", patterns: ["ups "] },
  { brand: "Vattenfall", domain: "vattenfall.de", patterns: ["vattenfall"] },
  { brand: "E.ON", domain: "eon.de", patterns: ["e.on", "eon energie"] },
  { brand: "Octopus Energy", domain: "octopusenergy.de", patterns: ["octopus energy"] },
  { brand: "Tibber", domain: "tibber.com", patterns: ["tibber"] },
  { brand: "Rundfunkbeitrag", domain: "rundfunkbeitrag.de", patterns: ["rundfunkbeitrag", "ard zdf", "beitragsservice"] },

  // --- Arbeitgeber & Behörden ---
  { brand: "Land Hessen", customIcon: "land-hessen", bgColor: "#f0f7ff", patterns: ["land hessen", "hessisches competence center"] },
];

const EXPLICIT_DOMAIN_RE =
  /\b([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:de|com|net|org|eu|io|app|ai|co|info|ch|at|shop|store|tv|me|so|md|capital|fitness))\b/i;

const IGNORED_DOMAINS = new Set([
  "paypal.com",
  "paypal.de",
  "sumup.com",
  "stripe.com",
]);

function normalizeForMatch(raw: string): string {
  return ` ${raw
    .toLowerCase()
    .replace(/[*_/|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()} `;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Resolves a merchant name to a brand & domain for logo fetching.
 * Returns null if no reliable brand or domain is recognized (caller renders a clean icon fallback).
 */
export function resolveMerchantBrand(
  merchant: string
): MerchantBrandMatch | null {
  const trimmed = merchant.trim();
  if (!trimmed) return null;

  // 1. Exact/substring match against curated brand list (longest pattern wins)
  const hay = normalizeForMatch(trimmed);
  let best: { rule: BrandRule; score: number } | null = null;

  for (const rule of BRAND_RULES) {
    for (const pat of rule.patterns) {
      const p = pat.toLowerCase().trim();
      if (!p) continue;
      // All patterns must start at a word boundary so "e center" does not match
      // "Competence Center". Short patterns (<= 3 chars like "dm", "kfc", "aok", "obi", "n26", "dkb", "dhl", "ups", "dpd")
      // also require a trailing boundary so "dm" does not match "admin" or "nordmann".
      const endsWithSeparator = /[^a-z0-9äöüß]$/.test(p);
      const matched =
        p.length <= 4
          ? new RegExp(
              `(^|[^a-z0-9äöüß])${escapeRegExp(p)}${endsWithSeparator ? "" : "([^a-z0-9äöüß]|$)"}`,
              "i"
            ).test(hay)
          : new RegExp(`(^|[^a-z0-9äöüß])${escapeRegExp(p)}`, "i").test(hay);

      if (matched) {
        const score = p.length;
        if (!best || score > best.score) {
          best = { rule, score };
        }
      }
    }
  }

  if (best) {
    return {
      brand: best.rule.brand,
      domain: best.rule.domain,
      customIcon: best.rule.customIcon,
      bgColor: best.rule.bgColor,
    };
  }

  // 2. Fallback: explicit domain mentioned in merchant name (e.g. "shop.example.de")
  const domainMatch = EXPLICIT_DOMAIN_RE.exec(trimmed.toLowerCase());
  if (domainMatch) {
    const candidate = domainMatch[1].replace(/^www\./, "");
    if (!IGNORED_DOMAINS.has(candidate)) {
      return {
        brand: trimmed,
        domain: candidate,
      };
    }
  }

  return null;
}

/**
 * Resolves the brand for a whole transaction. Interest & other capital income on the
 * Trade Republic account often carries a generic notification text as its merchant
 * (e.g. "Du hast Zinsen erhalten"), so the account decides when the name has no brand.
 */
export function resolveTransactionBrand({
  merchant,
  categoryId,
  accountId,
}: {
  merchant: string;
  categoryId?: string | null;
  accountId?: string | null;
}): MerchantBrandMatch | null {
  const brand = resolveMerchantBrand(merchant);
  if (brand) return brand;
  if (
    accountId === "acc_trade_republic" &&
    categoryId === "cat_kapitalertraege"
  ) {
    return resolveMerchantBrand("Trade Republic");
  }
  return null;
}

export function buildMerchantLogoUrl(domain: string): string {
  return `/api/merchant-logo?domain=${encodeURIComponent(domain)}`;
}
