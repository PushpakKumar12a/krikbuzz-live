// Curated historical finals. Keep these separate from the match API and its live status.
export const icc = "https://www.icc-cricket.com";

export const finals = [
  {
    series: "Champions Trophy", format: "ODI", date: "9 Mar 2025", venue: "Dubai",
    teams: [
      { name: "New Zealand", flag: "nz", score: "251/7", overs: 50 },
      { name: "India", flag: "in", score: "254/6", overs: 49 },
    ],
    result: "India won by 4 wickets",
    stat: "76", fact: "Runs by Rohit Sharma in India’s chase against New Zealand in the 2025 Champions Trophy final.",
    report: icc + "/news/live-india-and-new-zealand-on-crossroads-in-the-champions-trophy-final",
    video: icc + "/videos/india-triumph-over-new-zealand-to-win-tournament-match-highlights-champions-trophy-2025",
    poster: "prd/m0dgqh2kidkmnn9onzsm",
    headline: "India lift the Champions Trophy in Dubai",
  },
  {
    series: "Women’s T20 World Cup", format: "T20", date: "20 Oct 2024", venue: "Dubai",
    teams: [
      { name: "New Zealand", flag: "nz", score: "158/5", overs: 20 },
      { name: "South Africa", flag: "za", score: "126/9", overs: 20 },
    ],
    result: "New Zealand won by 32 runs",
    stat: "3/24", fact: "Amelia Kerr’s bowling figures for New Zealand in the 2024 Women’s T20 World Cup final. She also scored 43.",
    report: icc + "/news/live-match-report-cricket-final-south-africa-new-zealand-dubai-icc-women-s-t20-world-cup-2024",
    video: icc + "/videos/dominant-new-zealand-secure-maiden-title-final-match-highlights-wt20wc-2024",
    poster: "v1729445264/prd/tgnrgpaw0zequktjhkom",
    headline: "New Zealand claim their first Women’s T20 World Cup",
  },
  {
    series: "Men’s T20 World Cup", format: "T20", date: "29 Jun 2024", venue: "Barbados",
    teams: [
      { name: "India", flag: "in", score: "176/7", overs: 20 },
      { name: "South Africa", flag: "za", score: "169/8", overs: 20 },
    ],
    result: "India won by 7 runs",
    stat: "7", fact: "Runs separated India and South Africa at the end of the 2024 Men’s T20 World Cup final in Barbados.",
    report: icc + "/tournaments/t20cricketworldcup/news/live-india-and-south-africa-face-off-in-t20-world-cup-final",
    video: icc + "/videos/india-script-stunning-title-win-match-highlights-sa-v-ind-t20wc-2024-final",
    poster: "v1719697137/prd/e3fsamr57ksoafewdm0w",
    headline: "India hold off South Africa in a last-over finish",
  },
  {
    series: "Men’s Cricket World Cup", format: "ODI", date: "19 Nov 2023", venue: "Ahmedabad",
    teams: [
      { name: "India", flag: "in", score: "240", overs: 50 },
      { name: "Australia", flag: "au", score: "241/4", overs: 43 },
    ],
    result: "Australia won by 6 wickets",
    stat: "137", fact: "Runs scored by Travis Head as Australia chased down India’s total in the 2023 World Cup final.",
    report: icc + "/news/awesome-australia-beat-india-to-win-the-icc-mens-cricket-world-cup",
    video: icc + "/videos/relive-the-final-over-of-australia-s-epic-win-cwc23",
    poster: "prd/l4yyozhgqz44wrkvxp1z",
    headline: "The final over of Australia’s World Cup win",
  },
];

export type Final = (typeof finals)[number];
