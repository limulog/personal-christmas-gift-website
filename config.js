// ======================================================================
//  LIMULOG — CENTRAL CONFIGURATION  (the one file to edit)
// ======================================================================
//  THE KISS ECONOMY
//  ----------------
//  The counter starts at 1,000,000,000,000,000,000,000  (1 followed by 21 zeros).
//  Every activity "spends" part of that balance, exactly once. The shares below
//  are designed so that finishing ALL EIGHT activities uses up the balance to
//  EXACTLY ZERO:
//
//      Missing You ........ 249,999,999,999,999,999,900   (250 quintillion, minus the 100 kept for real life)
//      Cooking Together ... 143,000,000,000,000,000,000   (143 = "I love you": I=1 letter, love=4, you=3)
//      Hug Me .............  99,000,000,000,000,000,000
//      Goodnight .......... 111,000,000,000,000,000,000   (make a wish, it is 11:11)
//      Secret Letter ......  52,000,000,000,000,000,000   (one for every week of the year)
//      Let's Talk ......... 100,000,000,000,000,000,000
//      Our Little Adventure 245,000,000,000,000,000,000   (= the 10 destinations below, added up)
//      Real-Life Kisses ...                         100   (moved into the separate real-life jar)
//      ------------------------------------------------
//      TOTAL .............. 1,000,000,000,000,000,000,000  = initialBalance
//
//  On every start the server checks this sum. If it is not exactly equal to
//  initialBalance the server refuses to start and tells you the difference,
//  so the economy can never silently drift.
//
//  All amounts are WHOLE numbers written as strings (they are far too big for a
//  normal JavaScript number; the server uses BigInt and stores TEXT in SQLite).
// ======================================================================
module.exports = {
  // 1 followed by 21 zeros. Can only be changed BEFORE the first kiss is spent.
  initialBalance: '1000000000000000000000',

  // Real-life kisses: moved from the virtual balance into a separate jar.
  // They are tracked on their own ("owed" / "given") and never mixed with virtual kisses.
  realLifeKisses: '100',

  // The six single-step activities (Our Little Adventure is made of the destinations below).
  costs: {
    missing_you: '249999999999999999900',
    cooking:     '143000000000000000000',
    hug:         '99000000000000000000',
    goodnight:   '111000000000000000000',
    letter:      '52000000000000000000',
    talk:        '100000000000000000000'
  },

  // Our Little Adventure: each destination can pay out its reward ONCE.
  // The adventure's total cost is simply the sum of all rewards.
  // lat/lng are real coordinates. "id" must be unique, lowercase letters/numbers/dashes.
  destinations: [
    { id: 'paris',      name: 'Paris, France',            lat: 48.8566,  lng: 2.3522,    reward: '40000000000000000000', description: 'A picnic under the Eiffel Tower, and a kiss at sunset on the Seine.' },
    { id: 'tokyo',      name: 'Tokyo, Japan',             lat: 35.6762,  lng: 139.6503,  reward: '35000000000000000000', description: 'Neon streets, ramen at midnight and cherry blossoms in spring.' },
    { id: 'newyork',    name: 'New York, USA',            lat: 40.7128,  lng: -74.0060,  reward: '30000000000000000000', description: 'Ice skating in Central Park with warm hands in one pocket.' },
    { id: 'rome',       name: 'Rome, Italy',              lat: 41.9028,  lng: 12.4964,   reward: '28000000000000000000', description: 'Real pasta, gelato by the fountain, and you laughing at me.' },
    { id: 'sydney',     name: 'Sydney, Australia',        lat: -33.8688, lng: 151.2093,  reward: '25000000000000000000', description: 'The Opera House, the harbour, and a very big sunny day.' },
    { id: 'santorini',  name: 'Santorini, Greece',        lat: 36.3932,  lng: 25.4615,   reward: '22000000000000000000', description: 'White walls, blue domes, and sunset kisses on the cliffs.' },
    { id: 'losangeles', name: 'Los Angeles, USA',         lat: 34.0522,  lng: -118.2437, reward: '20000000000000000000', description: 'Palm trees, suitcases and hand-holding. Our first big trip.' },
    { id: 'reykjavik',  name: 'Reykjavik, Iceland',       lat: 64.1466,  lng: -21.9426,  reward: '18000000000000000000', description: 'Chasing the northern lights, wrapped in one big blanket.' },
    { id: 'rio',        name: 'Rio de Janeiro, Brazil',   lat: -22.9068, lng: -43.1729,  reward: '15000000000000000000', description: 'Beach days, Sugarloaf at golden hour, and dancing with you.' },
    { id: 'marrakech',  name: 'Marrakech, Morocco',       lat: 31.6295,  lng: -7.9811,   reward: '12000000000000000000', description: 'Colourful markets, mint tea, and getting happily lost together.' }
  ],

  // The secret date. This is only the STARTING entrance password: on the first run the server
  // stores it (hashed) in the database. Digits only: DDMMYYYY = 10 February 2026.
  // (You can also set ENTRANCE_PASSWORD in .env, or change it later in /admin.)
  entranceDate: '10022026',

  // Christmas welcome screen (shown once, right after the entrance password)
  welcome: {
    title: 'Merry Christmas, My Love! \u2764\uFE0F',
    subtitle: 'One little world, two silly hearts, and a million reasons to kiss you.',
    letterTitle: 'A Christmas Letter For You',
    letter:
`My favorite person,

Merry Christmas.

I made you a tiny world where we can hug, cook, travel and say goodnight, even when we are far apart.

Every kiss in here is a promise: one day, all of them will be real.

You are my favorite gift, today and every day.

Love,
limu.`,
    button: 'Open Our Little World \u2764\uFE0F'
  },

  // Default text of the secret letter (editable later in /admin)
  defaultLetter: {
    title: 'A Little Letter For You',
    content:
`Hey, my favorite person.

If you're reading this, I just wanted to remind you how lucky I am to have you.

Even on ordinary days, you make everything feel a little more special.

I wish I could give you a kiss right now.

Until then, keep this little piece of my heart.

Love,
limu.`
  }
};
