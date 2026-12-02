/**
 * Verse of the day + daily devotional. Verse text is always fetched from the
 * selected (licensed) translation; the devotional reflections below are
 * original writing for this app, in English and Tamil.
 */

export type VerseRef = { book: string; chapter: number; verse: number };

export const DAILY_VERSES: VerseRef[] = [
  { book: "JHN", chapter: 3, verse: 16 }, { book: "PSA", chapter: 23, verse: 1 }, { book: "PRO", chapter: 3, verse: 5 },
  { book: "PHP", chapter: 4, verse: 13 }, { book: "JER", chapter: 29, verse: 11 }, { book: "ROM", chapter: 8, verse: 28 },
  { book: "ISA", chapter: 41, verse: 10 }, { book: "MAT", chapter: 11, verse: 28 }, { book: "PSA", chapter: 46, verse: 1 },
  { book: "JOS", chapter: 1, verse: 9 }, { book: "PHP", chapter: 4, verse: 6 }, { book: "ROM", chapter: 12, verse: 2 },
  { book: "2TI", chapter: 1, verse: 7 }, { book: "PSA", chapter: 119, verse: 105 }, { book: "MAT", chapter: 6, verse: 33 },
  { book: "ISA", chapter: 40, verse: 31 }, { book: "1PE", chapter: 5, verse: 7 }, { book: "PSA", chapter: 37, verse: 4 },
  { book: "HEB", chapter: 11, verse: 1 }, { book: "GAL", chapter: 5, verse: 22 }, { book: "PRO", chapter: 16, verse: 3 },
  { book: "LAM", chapter: 3, verse: 22 }, { book: "1CO", chapter: 13, verse: 4 }, { book: "EPH", chapter: 2, verse: 8 },
  { book: "MAT", chapter: 5, verse: 16 }, { book: "JHN", chapter: 14, verse: 6 }, { book: "ROM", chapter: 5, verse: 8 },
  { book: "PSA", chapter: 34, verse: 8 }, { book: "ISA", chapter: 26, verse: 3 }, { book: "MIC", chapter: 6, verse: 8 },
  { book: "PSA", chapter: 27, verse: 1 }, { book: "JAS", chapter: 1, verse: 5 }, { book: "2CO", chapter: 5, verse: 17 },
  { book: "HEB", chapter: 13, verse: 5 }, { book: "PSA", chapter: 91, verse: 1 }, { book: "JHN", chapter: 16, verse: 33 },
  { book: "ROM", chapter: 15, verse: 13 }, { book: "COL", chapter: 3, verse: 23 }, { book: "1JN", chapter: 1, verse: 9 },
  { book: "PSA", chapter: 139, verse: 14 }, { book: "MAT", chapter: 28, verse: 20 }, { book: "NUM", chapter: 6, verse: 24 },
  { book: "DEU", chapter: 31, verse: 6 }, { book: "PSA", chapter: 121, verse: 2 }, { book: "ZEP", chapter: 3, verse: 17 },
  { book: "ISA", chapter: 43, verse: 2 }, { book: "PRO", chapter: 18, verse: 10 }, { book: "JHN", chapter: 15, verse: 5 },
  { book: "EPH", chapter: 3, verse: 20 }, { book: "PHP", chapter: 1, verse: 6 }, { book: "1TH", chapter: 5, verse: 16 },
  { book: "PSA", chapter: 100, verse: 4 }, { book: "HEB", chapter: 4, verse: 16 }, { book: "PSA", chapter: 51, verse: 10 },
  { book: "MAT", chapter: 7, verse: 7 }, { book: "JHN", chapter: 10, verse: 10 }, { book: "1CO", chapter: 10, verse: 13 },
  { book: "GAL", chapter: 6, verse: 9 }, { book: "PSA", chapter: 16, verse: 11 }, { book: "PSA", chapter: 118, verse: 24 },
  { book: "LUK", chapter: 1, verse: 37 }, { book: "ROM", chapter: 12, verse: 12 }, { book: "JAS", chapter: 4, verse: 8 },
  { book: "PSA", chapter: 55, verse: 22 }, { book: "PRO", chapter: 4, verse: 23 }, { book: "REV", chapter: 21, verse: 4 },
];

export function dayOfYear(date = new Date()): number {
  const start = new Date(date.getFullYear(), 0, 0);
  return Math.floor((date.getTime() - start.getTime()) / 86_400_000);
}

export function verseOfDay(date = new Date()): VerseRef {
  return DAILY_VERSES[(dayOfYear(date) + date.getFullYear()) % DAILY_VERSES.length];
}

type Bilingual = { en: string; ta: string };
export type Devotional = { ref: VerseRef; title: Bilingual; reflection: Bilingual; prayer: Bilingual; question: Bilingual };

export const DEVOTIONALS: Devotional[] = [
  {
    ref: { book: "PSA", chapter: 23, verse: 1 },
    title: { en: "The Shepherd who provides", ta: "தேவைகளைச் சந்திக்கும் மேய்ப்பர்" },
    reflection: {
      en: "A shepherd knows each sheep, leads it to pasture and protects it at night. Before you plan, spend or worry today, remember you are not walking alone — you are cared for by Someone who knows what you need.",
      ta: "மேய்ப்பன் தன் ஒவ்வொரு ஆட்டையும் அறிந்து, மேய்ச்சலுக்கு நடத்தி, இரவில் காக்கிறான். இன்று திட்டமிடுவதற்கும் செலவழிப்பதற்கும் கவலைப்படுவதற்கும் முன், நீங்கள் தனியாக நடக்கவில்லை என்பதை நினைவில் கொள்ளுங்கள் — உங்கள் தேவையை அறிந்தவர் உங்களைப் பராமரிக்கிறார்.",
    },
    prayer: {
      en: "Lord, be my shepherd today. Lead my choices and quiet my anxious thoughts. Amen.",
      ta: "ஆண்டவரே, இன்று என் மேய்ப்பராக இருங்கள். என் தீர்மானங்களை நடத்தி, கலங்கும் என் எண்ணங்களை அமைதிப்படுத்துங்கள். ஆமென்.",
    },
    question: { en: "Where do you need to trust God's provision today?", ta: "இன்று எந்தக் காரியத்தில் தேவனுடைய பராமரிப்பை நம்ப வேண்டியிருக்கிறது?" },
  },
  {
    ref: { book: "PRO", chapter: 3, verse: 5 },
    title: { en: "Trust before understanding", ta: "புரிவதற்கு முன் நம்பிக்கை" },
    reflection: {
      en: "We like to understand everything before we take a step. Faith often works the other way: we trust, take the next faithful step, and understanding follows later. Bring the decision you are weighing to God before you lean on your own reasoning.",
      ta: "ஒரு அடி எடுத்து வைப்பதற்கு முன் எல்லாவற்றையும் புரிந்துகொள்ள விரும்புகிறோம். விசுவாசமோ பெரும்பாலும் மறுபடியாகச் செயல்படுகிறது: நாம் நம்புகிறோம், அடுத்த உண்மையான அடியை எடுக்கிறோம், புரிதல் பின்னர் வருகிறது. நீங்கள் யோசித்துக்கொண்டிருக்கும் தீர்மானத்தை உங்கள் சொந்த அறிவைச் சார்வதற்கு முன் தேவனிடம் கொண்டு செல்லுங்கள்.",
    },
    prayer: { en: "Father, I trust You with what I cannot see. Make my path straight. Amen.", ta: "பிதாவே, நான் காணாதவற்றையும் உம்மிடம் ஒப்புவிக்கிறேன். என் பாதையைச் செவ்வைப்படுத்தும். ஆமென்." },
    question: { en: "What decision can you surrender to God first?", ta: "எந்தத் தீர்மானத்தை முதலில் தேவனிடம் ஒப்புவிக்கலாம்?" },
  },
  {
    ref: { book: "MAT", chapter: 11, verse: 28 },
    title: { en: "Rest for the weary", ta: "களைத்தவர்களுக்கு இளைப்பாறுதல்" },
    reflection: {
      en: "Jesus does not say “work harder” to the tired. He says “come to me.” Rest is not only sleep; it is setting down burdens you were never meant to carry alone. Name one weight and hand it over in prayer.",
      ta: "களைத்துப்போனவர்களிடம் இயேசு “இன்னும் கடினமாக உழையுங்கள்” என்று சொல்லவில்லை; “என்னிடத்தில் வாருங்கள்” என்கிறார். இளைப்பாறுதல் தூக்கம் மட்டுமல்ல; நீங்கள் தனியாகச் சுமக்கக் கூடாத சுமைகளை இறக்கி வைப்பதுமாகும். ஒரு சுமையைப் பெயரிட்டு ஜெபத்தில் அவரிடம் ஒப்படையுங்கள்.",
    },
    prayer: { en: "Jesus, I come to You tired. Give me Your rest and Your peace. Amen.", ta: "இயேசுவே, களைப்புடன் உம்மிடம் வருகிறேன். உம்முடைய இளைப்பாறுதலையும் சமாதானத்தையும் தாரும். ஆமென்." },
    question: { en: "Which burden will you hand over today?", ta: "இன்று எந்தச் சுமையை அவரிடம் ஒப்படைப்பீர்கள்?" },
  },
  {
    ref: { book: "PHP", chapter: 4, verse: 6 },
    title: { en: "From worry to prayer", ta: "கவலையிலிருந்து ஜெபத்திற்கு" },
    reflection: {
      en: "Paul turns every worry into a prayer request — with thanksgiving. Gratitude changes how we see the problem: it reminds us of what God has already done. Write down one worry and one thing you are thankful for, side by side.",
      ta: "பவுல் ஒவ்வொரு கவலையையும் நன்றியுடன் கூடிய ஜெப விண்ணப்பமாக மாற்றுகிறார். நன்றியுணர்வு பிரச்சினையை நாம் பார்க்கும் விதத்தையே மாற்றுகிறது: தேவன் ஏற்கெனவே செய்தவற்றை நினைவூட்டுகிறது. ஒரு கவலையையும் நன்றி சொல்லும் ஒரு காரியத்தையும் அருகருகே எழுதுங்கள்.",
    },
    prayer: { en: "Lord, here are my worries — and my thanks. Guard my heart with Your peace. Amen.", ta: "ஆண்டவரே, இதோ என் கவலைகளும் என் நன்றியும். உம்முடைய சமாதானத்தால் என் இருதயத்தைக் காத்துக்கொள்ளும். ஆமென்." },
    question: { en: "What are you thankful for in the middle of this worry?", ta: "இந்தக் கவலையின் நடுவிலும் எதற்காக நன்றி செலுத்துகிறீர்கள்?" },
  },
  {
    ref: { book: "ISA", chapter: 40, verse: 31 },
    title: { en: "Strength renewed", ta: "புதுப்பிக்கப்படும் பெலன்" },
    reflection: {
      en: "Waiting on the Lord is not passive. It is choosing to depend on His timing and strength rather than our own. Like an eagle riding the wind, we rise not by flapping harder but by resting on what lifts us.",
      ta: "கர்த்தருக்குக் காத்திருப்பது செயலற்ற நிலை அல்ல. நம்முடைய பெலனைவிட அவருடைய நேரத்தையும் பெலனையும் சார்ந்திருக்கத் தேர்ந்தெடுப்பதாகும். காற்றில் மிதக்கும் கழுகைப் போல, கடுமையாகச் சிறகடிப்பதால் அல்ல, நம்மை உயர்த்துகிறவரைச் சார்ந்திருப்பதால் உயருகிறோம்.",
    },
    prayer: { en: "Lord, I wait on You. Renew my strength for today's work. Amen.", ta: "கர்த்தாவே, உமக்குக் காத்திருக்கிறேன். இன்றைய பணிக்கான பெலனைப் புதுப்பியும். ஆமென்." },
    question: { en: "Where are you running on your own strength?", ta: "எங்கே உங்கள் சொந்த பெலத்தால் மட்டும் ஓடிக்கொண்டிருக்கிறீர்கள்?" },
  },
  {
    ref: { book: "MAT", chapter: 6, verse: 33 },
    title: { en: "First things first", ta: "முதலாவது தேவனுடைய ராஜ்யம்" },
    reflection: {
      en: "Our calendars and budgets reveal our priorities. Jesus invites us to put God's kingdom first and trust Him with the rest. Look at today's plans: is there room to seek Him before everything else?",
      ta: "நம் நாட்காட்டியும் வரவுசெலவுத் திட்டமும் நம் முன்னுரிமைகளைக் காட்டுகின்றன. தேவனுடைய ராஜ்யத்தை முதலாவது தேடி, மற்றவற்றை அவரிடம் நம்பி ஒப்படைக்க இயேசு அழைக்கிறார். இன்றைய திட்டங்களைப் பாருங்கள்: எல்லாவற்றுக்கும் முன் அவரைத் தேட இடம் இருக்கிறதா?",
    },
    prayer: { en: "Lord, order my priorities. Let my time and money honour You. Amen.", ta: "ஆண்டவரே, என் முன்னுரிமைகளை ஒழுங்குபடுத்தும். என் நேரமும் பணமும் உமக்கு மகிமையாக இருக்கட்டும். ஆமென்." },
    question: { en: "What would “seeking first” look like in your schedule today?", ta: "இன்றைய அட்டவணையில் “முதலாவது தேடுவது” எப்படி இருக்கும்?" },
  },
  {
    ref: { book: "LAM", chapter: 3, verse: 22 },
    title: { en: "New every morning", ta: "காலைதோறும் புதியவை" },
    reflection: {
      en: "Yesterday's failures do not define today. God's mercies are fresh each morning, not leftovers from yesterday. Begin today with the confidence that His faithfulness is greater than your mistakes.",
      ta: "நேற்றைய தோல்விகள் இன்றைய நாளைத் தீர்மானிப்பதில்லை. தேவனுடைய இரக்கங்கள் நேற்றைய மீதியல்ல; காலைதோறும் புதியவை. உங்கள் தவறுகளைவிட அவருடைய உண்மைத்தன்மை பெரியது என்ற நம்பிக்கையுடன் இன்றைய நாளைத் தொடங்குங்கள்.",
    },
    prayer: { en: "Faithful God, thank You for new mercy today. Help me start again. Amen.", ta: "உண்மையுள்ள தேவனே, இன்றைய புதிய இரக்கத்திற்காக நன்றி. மீண்டும் தொடங்க எனக்கு உதவும். ஆமென்." },
    question: { en: "What do you need to let go of from yesterday?", ta: "நேற்றிலிருந்து எதை விட்டுவிட வேண்டும்?" },
  },
  {
    ref: { book: "JOS", chapter: 1, verse: 9 },
    title: { en: "Courage with company", ta: "துணையுடன் வரும் தைரியம்" },
    reflection: {
      en: "God's command to be strong comes with a promise: “I am with you.” Courage is not the absence of fear but the presence of God in the middle of it. Face the hard conversation or task today knowing you are accompanied.",
      ta: "பலங்கொள்ளுங்கள் என்ற தேவனுடைய கட்டளை “நான் உன்னோடு இருக்கிறேன்” என்ற வாக்குத்தத்தத்துடன் வருகிறது. தைரியம் என்பது பயமில்லாமை அல்ல; பயத்தின் நடுவிலும் தேவனுடைய பிரசன்னம். இன்றைய கடினமான உரையாடலையோ பணியையோ அவர் உடனிருக்கிறார் என்ற நிச்சயத்துடன் எதிர்கொள்ளுங்கள்.",
    },
    prayer: { en: "Lord, make me strong and courageous, because You go with me. Amen.", ta: "கர்த்தாவே, நீர் என்னோடு வருவதால், என்னைப் பலமும் தைரியமும் உள்ளவனாக/உள்ளவளாக்கும். ஆமென்." },
    question: { en: "What are you afraid to start?", ta: "எதைத் தொடங்க நீங்கள் பயப்படுகிறீர்கள்?" },
  },
  {
    ref: { book: "PSA", chapter: 119, verse: 105 },
    title: { en: "A lamp for the next step", ta: "அடுத்த அடிக்கு ஒரு விளக்கு" },
    reflection: {
      en: "A lamp in the ancient world lit only a few steps ahead — enough for the next move, not the whole road. God's Word often gives us light for today rather than a map for the year. Read slowly and look for today's step.",
      ta: "பழங்காலத்து விளக்கு சில அடிகள் தூரம் மட்டுமே ஒளி தந்தது — முழுப் பாதைக்கு அல்ல, அடுத்த அடிக்குப் போதுமானது. தேவனுடைய வசனம் பெரும்பாலும் வருடத்துக்கான வரைபடத்தைவிட இன்றைய ஒளியைத் தருகிறது. மெதுவாக வாசித்து இன்றைய அடியைத் தேடுங்கள்.",
    },
    prayer: { en: "Lord, light my next step through Your Word. Amen.", ta: "ஆண்டவரே, உம்முடைய வசனத்தால் என் அடுத்த அடியை ஒளிரச் செய்யும். ஆமென்." },
    question: { en: "What is the next faithful step in front of you?", ta: "உங்கள் முன் இருக்கும் அடுத்த உண்மையான அடி எது?" },
  },
  {
    ref: { book: "COL", chapter: 3, verse: 23 },
    title: { en: "Ordinary work, holy purpose", ta: "சாதாரண வேலை, பரிசுத்த நோக்கம்" },
    reflection: {
      en: "Emails, accounts, cooking and study can all be offered to God. When we work “as for the Lord,” ordinary tasks gain meaning and our motivation shifts from applause to faithfulness.",
      ta: "மின்னஞ்சல், கணக்குகள், சமையல், படிப்பு — எல்லாவற்றையும் தேவனுக்கு அர்ப்பணிக்கலாம். “கர்த்தருக்கென்று” வேலை செய்யும்போது சாதாரண வேலைகளும் அர்த்தம் பெறுகின்றன; பாராட்டை அல்ல, உண்மைத்தன்மையை நோக்கி நம் ஊக்கம் மாறுகிறது.",
    },
    prayer: { en: "Lord, receive my work today as an offering to You. Amen.", ta: "ஆண்டவரே, இன்றைய என் வேலையை உமக்குச் செலுத்தும் காணிக்கையாக ஏற்றுக்கொள்ளும். ஆமென்." },
    question: { en: "Which task today can you do “for the Lord”?", ta: "இன்று எந்த வேலையைக் “கர்த்தருக்கென்று” செய்யலாம்?" },
  },
  {
    ref: { book: "HEB", chapter: 13, verse: 5 },
    title: { en: "Contentment", ta: "போதுமென்ற மனம்" },
    reflection: {
      en: "Contentment is not having everything; it is knowing that God will never leave us. Money is a good servant and a poor master. As you review your spending, ask whether your heart is resting in God or in your balance.",
      ta: "போதுமென்ற மனம் எல்லாவற்றையும் பெற்றிருப்பது அல்ல; தேவன் நம்மை ஒருபோதும் கைவிடார் என்று அறிந்திருப்பதாகும். பணம் நல்ல வேலைக்காரன், மோசமான எஜமான். உங்கள் செலவுகளைப் பார்க்கும்போது, உங்கள் இருதயம் தேவனில் இளைப்பாறுகிறதா அல்லது உங்கள் இருப்புத்தொகையிலா என்று கேளுங்கள்.",
    },
    prayer: { en: "Lord, teach me contentment. You are enough for me. Amen.", ta: "ஆண்டவரே, போதுமென்ற மனதைக் கற்றுத்தாரும். நீரே எனக்குப் போதுமானவர். ஆமென்." },
    question: { en: "What would “enough” look like this month?", ta: "இந்த மாதம் “போதும்” என்பது எப்படி இருக்கும்?" },
  },
  {
    ref: { book: "1PE", chapter: 5, verse: 7 },
    title: { en: "He cares for you", ta: "அவர் உங்களை விசாரிக்கிறார்" },
    reflection: {
      en: "Casting is a deliberate act — you throw the weight away from yourself. The reason we can do it is simple: He cares for us. Anxiety shrinks when it is carried by someone strong and kind.",
      ta: "“வைத்துவிடுவது” ஒரு திட்டமிட்ட செயல் — சுமையை உங்களிடமிருந்து எறிந்துவிடுகிறீர்கள். அதைச் செய்ய முடிவதற்குக் காரணம் எளிமையானது: அவர் நம்மை விசாரிக்கிறார். பெலனும் அன்பும் உள்ளவர் சுமக்கும்போது கவலை குறைகிறது.",
    },
    prayer: { en: "Lord, I cast my cares on You, because You care for me. Amen.", ta: "ஆண்டவரே, நீர் என்னை விசாரிக்கிறபடியால் என் கவலைகளை உம்மேல் வைக்கிறேன். ஆமென்." },
    question: { en: "What care will you cast on Him right now?", ta: "இப்போதே எந்தக் கவலையை அவர்மேல் வைப்பீர்கள்?" },
  },
  {
    ref: { book: "GAL", chapter: 5, verse: 22 },
    title: { en: "Fruit takes time", ta: "கனி பழுக்க நேரம் ஆகும்" },
    reflection: {
      en: "Fruit is not manufactured; it grows from staying connected to the vine. Love, joy, peace and patience grow as we stay close to God day after day. Small daily habits — reading, prayer, gratitude — are how roots go deep.",
      ta: "கனி உற்பத்தி செய்யப்படுவதில்லை; திராட்சைச் செடியோடு இணைந்திருப்பதால் வளர்கிறது. நாள்தோறும் தேவனுக்கு அருகில் இருக்கும்போது அன்பு, சந்தோஷம், சமாதானம், நீடிய பொறுமை வளர்கின்றன. வாசிப்பு, ஜெபம், நன்றி போன்ற சிறிய தினசரி பழக்கங்களால் வேர்கள் ஆழமாகின்றன.",
    },
    prayer: { en: "Holy Spirit, grow Your fruit in me, especially patience today. Amen.", ta: "பரிசுத்த ஆவியானவரே, உமது கனியை என்னில் வளரச் செய்யும் — இன்று விசேஷமாகப் பொறுமையை. ஆமென்." },
    question: { en: "Which fruit do you most need today?", ta: "இன்று உங்களுக்கு மிகவும் தேவையான கனி எது?" },
  },
  {
    ref: { book: "PSA", chapter: 118, verse: 24 },
    title: { en: "Receive today as a gift", ta: "இன்றைய நாளை ஒரு பரிசாக ஏற்றுக்கொள்ளுங்கள்" },
    reflection: {
      en: "Today is not just another date on the calendar; it is a day the Lord has made. Look for one moment of grace today — a kind word, a meal, a finished task — and thank God for it before you sleep.",
      ta: "இன்று நாட்காட்டியில் இன்னொரு தேதி மட்டுமல்ல; கர்த்தர் உண்டாக்கிய நாள். இன்று ஒரு கிருபையின் தருணத்தைத் தேடுங்கள் — ஒரு அன்பான வார்த்தை, ஒரு உணவு, முடிந்த ஒரு வேலை — தூங்குவதற்கு முன் அதற்காகத் தேவனுக்கு நன்றி சொல்லுங்கள்.",
    },
    prayer: { en: "Lord, thank You for this day. Help me rejoice in it. Amen.", ta: "கர்த்தாவே, இந்த நாளுக்காக நன்றி. இதில் களிகூர எனக்கு உதவும். ஆமென்." },
    question: { en: "Where did you notice grace today?", ta: "இன்று எங்கே கிருபையைக் கண்டீர்கள்?" },
  },
];

export function devotionalOfDay(date = new Date()): Devotional {
  return DEVOTIONALS[dayOfYear(date) % DEVOTIONALS.length];
}
