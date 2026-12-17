/* Chance Version 1 — data layer
   TODO (Supabase): replace these example objects with real queries.
   - profiles  -> public.profiles via get_discover_profiles()
   - groups    -> groups table (to be created)
   - matches   -> public.matches + public.messages
   Example people/groups below are illustration only, initials only,
   no stock faces, no real people. */
window.ChanceData = {
  languages: ["English", "Polski", "O'zbekcha", "Русский", "Українська"],
  interestGroups: [
    { label: "Sport & outdoors", items: ["Football", "Running", "Gym", "Cycling", "Hiking", "Swimming"] },
    { label: "Food & drink", items: ["Coffee", "Cooking", "Baking", "Tea", "Street food"] },
    { label: "Film, books & music", items: ["Cinema", "Books", "Live music", "Photography", "Art"] },
    { label: "Life", items: ["Travel", "Languages", "Animals", "Nature", "Games", "Making things"] }
  ],
  lookingFor: ["Something real", "Dates", "New people", "Chat first"],
  // Discover sections: find one person by interest (Groups = many people together)
  discoverSections: [
    { id: "all", label: "All", interests: [] },
    { id: "music", label: "🎵 Music", interests: ["Live music"] },
    { id: "cinema", label: "🎬 Cinema", interests: ["Cinema"] },
    { id: "coffee", label: "☕ Coffee", interests: ["Coffee", "Tea"] },
    { id: "sport", label: "⚽ Sport", interests: ["Football", "Running", "Gym", "Cycling", "Hiking", "Swimming"] },
    { id: "food", label: "🍳 Food", interests: ["Cooking", "Baking", "Street food"] },
    { id: "travel", label: "✈️ Travel", interests: ["Travel", "Languages", "Nature"] },
    { id: "art", label: "📚 Books & art", interests: ["Books", "Photography", "Art", "Making things"] }
  ],
  lookingForPeople: ["Men", "Women", "Others"],
  // Strict feed filter: "Women" only matches gender "Woman", etc.
  // No choice (empty/missing) matches nobody — never default to all.
  matchesLookingFor: function (gender, lookingForPeople) {
    var map = { Men: "Man", Women: "Woman", Others: "Other" };
    if (!lookingForPeople || !lookingForPeople.length) { return false; }
    return lookingForPeople.some(function (choice) { return map[choice] === gender; });
  },
  prompts: [
    "A perfect Sunday for me is…",
    "Two truths and a wish…",
    "Ask me about…",
    "I am happiest when…"
  ],
  profiles: [
    { id: "ex-anna", name: "Anna", age: 24, area: "Warsaw area", distance: "3 km away", gender: "Woman",
      interests: ["Coffee", "Cinema", "Travel"], studiesWork: "I study design", lookingFor: "Something real",
      promptQ: "A perfect Sunday for me is…", promptA: "Slow coffee, a long walk, and a film in the evening.",
      verified: true, color: "#C77E76" },
    { id: "ex-timur", name: "Timur", age: 26, area: "Warsaw area", distance: "5 km away", gender: "Man",
      interests: ["Football", "Cooking", "Live music"], studiesWork: "I work as a cook", lookingFor: "New people",
      promptQ: "Ask me about…", promptA: "The best street food in the city. I have a list.",
      color: "#A8B8A0" },
    { id: "ex-marta", name: "Marta", age: 23, area: "Praga area", distance: "6 km away", gender: "Woman",
      interests: ["Books", "Hiking", "Photography"], studiesWork: "I study psychology", lookingFor: "Chat first",
      promptQ: "I am happiest when…", promptA: "I am outside the city with a camera and no plan.",
      verified: true, color: "#D99A9A" },
    { id: "ex-oleksii", name: "Oleksii", age: 27, area: "Warsaw area", distance: "8 km away", gender: "Man",
      interests: ["Cycling", "Games", "Languages"], studiesWork: "I work in IT", lookingFor: "Dates",
      promptQ: "Two truths and a wish…", promptA: "I speak three languages, I cycle everywhere, and I wish for more free weekends.",
      color: "#C77E76" },
    { id: "ex-alex", name: "Alex", age: 25, area: "Warsaw area", distance: "4 km away", gender: "Other",
      interests: ["Art", "Coffee", "Travel"], studiesWork: "I work as a photographer", lookingFor: "New people",
      promptQ: "I am happiest when…", promptA: "Golden hour, a camera, and good company.",
      verified: true, color: "#A8B8A0" }
  ],
  // Example join requests for a group where you are admin (Version 1 demo)
  joinRequests: [
    { id: "req-1", groupName: "Your group", name: "Anna", age: 24, verified: true, note: "Hi, I would love to join!" },
    { id: "req-2", groupName: "Your group", name: "Timur", age: 26, verified: false, note: "Can I join please?" }
  ],
  groups: [
    { id: "g-football", dateOffset: 5, time: "11:00", durationDays: 30, name: "Sunday football", purpose: "Casual football, all levels", area: "Warsaw area",
      distance: "2 km away", members: 14, visibility: "public", interests: ["Football", "Running"],
      joined: true, unread: 2 },
    { id: "g-coffee", dateOffset: 0, time: "18:00", durationDays: 7, name: "Coffee & chat", purpose: "Meet new people over coffee", area: "City centre area",
      distance: "1 km away", members: 32, visibility: "public", interests: ["Coffee", "Languages"],
      joined: false, unread: 0 },
    { id: "g-cinema", dateOffset: 1, time: "19:30", durationDays: 30, name: "Cinema lovers", purpose: "One film a week, then talk about it", area: "Warsaw area",
      distance: "4 km away", members: 21, visibility: "private", interests: ["Cinema", "Art"],
      joined: false, unread: 0 },
    { id: "g-hiking", dateOffset: 4, time: "09:00", durationDays: 14, name: "Weekend hiking", purpose: "Day trips outside the city", area: "Near Warsaw",
      distance: "12 km away", members: 18, visibility: "public", interests: ["Hiking", "Nature"],
      joined: false, unread: 0 },
    { id: "g-books", dateOffset: 9, time: "17:00", durationDays: 30, name: "Book club", purpose: "One book a month, friendly talks", area: "Praga area",
      distance: "6 km away", members: 9, visibility: "private", interests: ["Books"],
      joined: false, unread: 0 },
    { id: "g-cooking", dateOffset: 2, time: "16:00", durationDays: 7, name: "Cook together", purpose: "Cook and eat together", area: "Warsaw area",
      distance: "7 km away", members: 11, visibility: "public", interests: ["Cooking", "Baking"],
      joined: false, unread: 0 }
  ],
  matches: [
    { id: "m-anna", profileId: "ex-anna", name: "Anna", color: "#C77E76",
      preview: "That film idea sounds good", time: "18:42", unread: 1,
      messages: [
        { from: "them", text: "Hi! I liked your prompt answer." },
        { from: "me", text: "Thank you. Coffee or cinema first?" },
        { from: "them", type: "voice", duration: 18, example: true },
        { from: "them", text: "That film idea sounds good" }
      ] },
    { id: "m-marta", profileId: "ex-marta", name: "Marta", color: "#D99A9A",
      preview: "You matched — say hello", time: "Yesterday", unread: 0,
      messages: [] }
  ],
  groupChats: {
    "g-football": [
      { from: "Timur", text: "Sunday 11:00, same place?" },
      { from: "Anna", text: "I am in. Bringing a friend." },
      { from: "Timur", type: "voice", duration: 12, example: true },
      { from: "me", text: "See you there." }
    ]
  }
};
