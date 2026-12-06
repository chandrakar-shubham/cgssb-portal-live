/**
 * Canonical subject taxonomy shared by the browser application and trusted
 * scoring Worker. Keep this module dependency-free and deterministic.
 */
export function normalizeSubjectName(rawSubject, contextText = "") {
  if (!rawSubject) return "Chhattisgarh General Studies";
  const s = rawSubject.trim();
  const lower = s.toLowerCase();
  const lowerContext = contextText.toLowerCase();

  if (lower.includes("science") && (lower.includes("computer") || lower.includes("कंप्यूटर"))) {
    if (["computer", "कंप्यूटर", "software", "hardware", "internet", "cpu", "ram", "rom", "ms word", "excel", "browser", "malware"].some(term => lowerContext.includes(term))) {
      return "Computer Knowledge";
    }
    return "General Science";
  }

  if (
    (lower.includes("mental") || lower.includes("aptitude") || lower.includes("गणित") || lower.includes("math")) &&
    (lower.includes("reasoning") || lower.includes("तर्कशक्ति") || lower.includes("रीजनिंग"))
  ) {
    if (["कोडिंग", "coding", "रक्त संबंध", "blood", "दिशा", "direction", "कथन", "निष्कर्ष", "syllogism", "seating"].some(term => lowerContext.includes(term))) {
      return "Reasoning";
    }
    return "Quantitative Aptitude";
  }

  if (
    lower === "general mental ability" || lower === "mental ability" ||
    lower.includes("मानसिक योग्यता") || lower.includes("मानसिक क्षमता") ||
    lower === "maths & mental ability"
  ) {
    if (["कोडिंग", "coding", "रक्त संबंध", "blood", "दिशा", "direction"].some(term => lowerContext.includes(term))) return "Reasoning";
    return "Quantitative Aptitude";
  }

  if (lower.includes("hindi") && (lower.includes("chhattisgarhi") || lower.includes("छत्तीसगढ़ी"))) {
    if (["हाना", "जनउला", "छत्तीसगढ़ी", "chhattisgarhi", "भाखा", "हलबी", "गोंडी"].some(term => lowerContext.includes(term))) return "Chhattisgarhi Language";
    return "General Hindi";
  }

  if (lower.includes("hindi") && lower.includes("english")) {
    if (["synonym", "antonym", "tense", "preposition", "comprehension", "english"].some(term => lowerContext.includes(term))) return "General English";
    return "General Hindi";
  }

  if (lower.includes("language") && lower.includes("computer")) return "Computer Knowledge";

  if ([
    "india general studies", "india gs", "indian gs", "general studies & aptitude (central)",
    "central exams general studies", "current affairs & national gk", "national gk",
    "indian polity & constitution", "indian history & national movement", "geography of india",
    "indian economy & development", "national current affairs",
  ].includes(lower)) return "India General Studies";

  if ([
    "chhattisgarh general studies", "chhattisgarh general studies (cgpsc)",
    "chhattisgarh special knowledge", "chhattisgarh special", "cg special knowledge",
    "cg special", "chhattisgarh gs", "cg gs", "chhattisgarh history & culture",
    "chhattisgarh geography & economy", "chhattisgarh special & land laws", "cg knowledge & culture",
  ].includes(lower)) return "Chhattisgarh General Studies";

  if (["general science & tech", "general science & technology", "science & technology", "science"].includes(lower)) return "General Science";
  if (lower.includes("pedagogy") || lower.includes("child development") || lower.includes("teaching aptitude")) return "Child Pedagogy & Teaching Methodology";
  if (lower === "english" || lower === "general english" || lower.includes("english language")) return "General English";
  if (lower === "hindi" || lower === "general hindi") return "General Hindi";
  if (lower === "chhattisgarhi" || lower === "chhattisgarhi language" || lower.includes("छत्तीसगढ़ी भाषा")) return "Chhattisgarhi Language";
  if (["computer", "computer applications", "computer awareness", "computer knowledge"].includes(lower)) return "Computer Knowledge";
  if (["quantitative aptitude", "mathematics", "maths", "math"].includes(lower)) return "Quantitative Aptitude";
  if (["reasoning", "reasoning ability", "logical reasoning"].includes(lower)) return "Reasoning";

  if (["general studies", "general knowledge", "gk", "gs"].includes(lower)) {
    if (["छत्तीसगढ़", "chhattisgarh", "बस्तर", "कलचुरी", "महानदी", "रायपुर"].some(term => lowerContext.includes(term))) return "Chhattisgarh General Studies";
    return "India General Studies";
  }
  return s;
}
