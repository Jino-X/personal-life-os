/** Protestant canon with USFM ids, English and Tamil names, and chapter counts. */
export type BibleBook = { id: string; en: string; ta: string; chapters: number; testament: "OT" | "NT" };

export const BOOKS: BibleBook[] = [
  { id: "GEN", en: "Genesis", ta: "ஆதியாகமம்", chapters: 50, testament: "OT" },
  { id: "EXO", en: "Exodus", ta: "யாத்திராகமம்", chapters: 40, testament: "OT" },
  { id: "LEV", en: "Leviticus", ta: "லேவியராகமம்", chapters: 27, testament: "OT" },
  { id: "NUM", en: "Numbers", ta: "எண்ணாகமம்", chapters: 36, testament: "OT" },
  { id: "DEU", en: "Deuteronomy", ta: "உபாகமம்", chapters: 34, testament: "OT" },
  { id: "JOS", en: "Joshua", ta: "யோசுவா", chapters: 24, testament: "OT" },
  { id: "JDG", en: "Judges", ta: "நியாயாதிபதிகள்", chapters: 21, testament: "OT" },
  { id: "RUT", en: "Ruth", ta: "ரூத்", chapters: 4, testament: "OT" },
  { id: "1SA", en: "1 Samuel", ta: "1 சாமுவேல்", chapters: 31, testament: "OT" },
  { id: "2SA", en: "2 Samuel", ta: "2 சாமுவேல்", chapters: 24, testament: "OT" },
  { id: "1KI", en: "1 Kings", ta: "1 இராஜாக்கள்", chapters: 22, testament: "OT" },
  { id: "2KI", en: "2 Kings", ta: "2 இராஜாக்கள்", chapters: 25, testament: "OT" },
  { id: "1CH", en: "1 Chronicles", ta: "1 நாளாகமம்", chapters: 29, testament: "OT" },
  { id: "2CH", en: "2 Chronicles", ta: "2 நாளாகமம்", chapters: 36, testament: "OT" },
  { id: "EZR", en: "Ezra", ta: "எஸ்றா", chapters: 10, testament: "OT" },
  { id: "NEH", en: "Nehemiah", ta: "நெகேமியா", chapters: 13, testament: "OT" },
  { id: "EST", en: "Esther", ta: "எஸ்தர்", chapters: 10, testament: "OT" },
  { id: "JOB", en: "Job", ta: "யோபு", chapters: 42, testament: "OT" },
  { id: "PSA", en: "Psalms", ta: "சங்கீதம்", chapters: 150, testament: "OT" },
  { id: "PRO", en: "Proverbs", ta: "நீதிமொழிகள்", chapters: 31, testament: "OT" },
  { id: "ECC", en: "Ecclesiastes", ta: "பிரசங்கி", chapters: 12, testament: "OT" },
  { id: "SNG", en: "Song of Songs", ta: "உன்னதப்பாட்டு", chapters: 8, testament: "OT" },
  { id: "ISA", en: "Isaiah", ta: "ஏசாயா", chapters: 66, testament: "OT" },
  { id: "JER", en: "Jeremiah", ta: "எரேமியா", chapters: 52, testament: "OT" },
  { id: "LAM", en: "Lamentations", ta: "புலம்பல்", chapters: 5, testament: "OT" },
  { id: "EZK", en: "Ezekiel", ta: "எசேக்கியேல்", chapters: 48, testament: "OT" },
  { id: "DAN", en: "Daniel", ta: "தானியேல்", chapters: 12, testament: "OT" },
  { id: "HOS", en: "Hosea", ta: "ஓசியா", chapters: 14, testament: "OT" },
  { id: "JOL", en: "Joel", ta: "யோவேல்", chapters: 3, testament: "OT" },
  { id: "AMO", en: "Amos", ta: "ஆமோஸ்", chapters: 9, testament: "OT" },
  { id: "OBA", en: "Obadiah", ta: "ஒபதியா", chapters: 1, testament: "OT" },
  { id: "JON", en: "Jonah", ta: "யோனா", chapters: 4, testament: "OT" },
  { id: "MIC", en: "Micah", ta: "மீகா", chapters: 7, testament: "OT" },
  { id: "NAM", en: "Nahum", ta: "நாகூம்", chapters: 3, testament: "OT" },
  { id: "HAB", en: "Habakkuk", ta: "ஆபகூக்", chapters: 3, testament: "OT" },
  { id: "ZEP", en: "Zephaniah", ta: "செப்பனியா", chapters: 3, testament: "OT" },
  { id: "HAG", en: "Haggai", ta: "ஆகாய்", chapters: 2, testament: "OT" },
  { id: "ZEC", en: "Zechariah", ta: "சகரியா", chapters: 14, testament: "OT" },
  { id: "MAL", en: "Malachi", ta: "மல்கியா", chapters: 4, testament: "OT" },
  { id: "MAT", en: "Matthew", ta: "மத்தேயு", chapters: 28, testament: "NT" },
  { id: "MRK", en: "Mark", ta: "மாற்கு", chapters: 16, testament: "NT" },
  { id: "LUK", en: "Luke", ta: "லூக்கா", chapters: 24, testament: "NT" },
  { id: "JHN", en: "John", ta: "யோவான்", chapters: 21, testament: "NT" },
  { id: "ACT", en: "Acts", ta: "அப்போஸ்தலர்", chapters: 28, testament: "NT" },
  { id: "ROM", en: "Romans", ta: "ரோமர்", chapters: 16, testament: "NT" },
  { id: "1CO", en: "1 Corinthians", ta: "1 கொரிந்தியர்", chapters: 16, testament: "NT" },
  { id: "2CO", en: "2 Corinthians", ta: "2 கொரிந்தியர்", chapters: 13, testament: "NT" },
  { id: "GAL", en: "Galatians", ta: "கலாத்தியர்", chapters: 6, testament: "NT" },
  { id: "EPH", en: "Ephesians", ta: "எபேசியர்", chapters: 6, testament: "NT" },
  { id: "PHP", en: "Philippians", ta: "பிலிப்பியர்", chapters: 4, testament: "NT" },
  { id: "COL", en: "Colossians", ta: "கொலோசெயர்", chapters: 4, testament: "NT" },
  { id: "1TH", en: "1 Thessalonians", ta: "1 தெசலோனிக்கேயர்", chapters: 5, testament: "NT" },
  { id: "2TH", en: "2 Thessalonians", ta: "2 தெசலோனிக்கேயர்", chapters: 3, testament: "NT" },
  { id: "1TI", en: "1 Timothy", ta: "1 தீமோத்தேயு", chapters: 6, testament: "NT" },
  { id: "2TI", en: "2 Timothy", ta: "2 தீமோத்தேயு", chapters: 4, testament: "NT" },
  { id: "TIT", en: "Titus", ta: "தீத்து", chapters: 3, testament: "NT" },
  { id: "PHM", en: "Philemon", ta: "பிலேமோன்", chapters: 1, testament: "NT" },
  { id: "HEB", en: "Hebrews", ta: "எபிரெயர்", chapters: 13, testament: "NT" },
  { id: "JAS", en: "James", ta: "யாக்கோபு", chapters: 5, testament: "NT" },
  { id: "1PE", en: "1 Peter", ta: "1 பேதுரு", chapters: 5, testament: "NT" },
  { id: "2PE", en: "2 Peter", ta: "2 பேதுரு", chapters: 3, testament: "NT" },
  { id: "1JN", en: "1 John", ta: "1 யோவான்", chapters: 5, testament: "NT" },
  { id: "2JN", en: "2 John", ta: "2 யோவான்", chapters: 1, testament: "NT" },
  { id: "3JN", en: "3 John", ta: "3 யோவான்", chapters: 1, testament: "NT" },
  { id: "JUD", en: "Jude", ta: "யூதா", chapters: 1, testament: "NT" },
  { id: "REV", en: "Revelation", ta: "வெளிப்படுத்தின விசேஷம்", chapters: 22, testament: "NT" },
];

export const BOOK_BY_ID = new Map(BOOKS.map((b) => [b.id, b]));

export function bookName(id: string, lang: "en" | "ta"): string {
  const book = BOOK_BY_ID.get(id);
  return book ? book[lang] : id;
}

export function reference(bookId: string, chapter: number, verse: number | null | undefined, lang: "en" | "ta", verseEnd?: number | null): string {
  const range = verse ? `:${verse}${verseEnd && verseEnd !== verse ? `–${verseEnd}` : ""}` : "";
  return `${bookName(bookId, lang)} ${chapter}${range}`;
}

export type ChapterRef = { book: string; chapter: number };

export function chaptersOf(ids: string[]): ChapterRef[] {
  return ids.flatMap((id) => {
    const book = BOOK_BY_ID.get(id)!;
    return Array.from({ length: book.chapters }, (_, i) => ({ book: id, chapter: i + 1 }));
  });
}
