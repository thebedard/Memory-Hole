// All of Memory Hole's words live here, day by day.
// Record tokens use [[original|corrected]].

export const PLAYER = { name: 'Sam Whitlow', short: 'S. Whitlow', grade: 'GS-9', title: 'Content Specialist', id: '0447' };
export const JO = 'Jo Pell';

export const SLOGANS = [
  'SAFETY IS FREEDOM',
  'PRIVACY IS HIDING',
  'SHARING IS CARING',
  'IF YOU SEE SOMETHING, WE SAW IT FIRST',
  'A WATCHED NEIGHBORHOOD IS A HAPPY NEIGHBORHOOD',
  'YOUR DATA, OUR DUTY',
  'NOTHING TO HIDE, NOTHING TO FEAR',
  'TRUST THE RECORD',
];

export const DAYS = [
  {
    n: 1,
    weekday: 'Monday',
    briefing: {
      title: 'Morning Message from the Director',
      body: [
        'Good morning, Ward 9.',
        'Thanks to the Department’s careful stewardship, the Household Grocery Credit has been <b>raised to $80</b> per month, effective today.',
        'Rumors of a previous, larger amount are misinformation. Please report them.',
        'Thank you for your trust.',
      ],
    },
    deskNote: {
      from: 'J',
      text: 'Lost & Found bin.\nBehind Suds & Sundries.\nTonight, after midnight.\nCome alone. Come quiet.\n— J',
      hint: 'Jo sits two desks over. Jo has not looked at you all morning.',
    },
    inbox: [
      { from: 'Gil Bratton, Deputy Asst. Director', subject: 'Priority tickets for today (action required)', body: 'Sam,\n\nPlease action T-1101 through T-1103 by end of day. As a reminder, every ticket is reviewed by Clarity Audit, and every review is reviewed.\n\nThanks for being a team player!\n\nGil' },
      { from: 'Human Resources', subject: 'Updated Acceptable Thoughts Policy (v12)', body: 'All staff,\n\nThe Acceptable Thoughts Policy has been updated. Changes are effective retroactively. There is no need to read it; your acknowledgment has been recorded.\n\nHR' },
      { from: 'IT Service Desk', subject: 'Your device will restart', body: 'Your device will restart tonight to install important security updates. Do not turn off your device. Do not turn off.' },
    ],
    tickets: [
      {
        id: 'T-1101', type: 'records', title: 'Grocery Credit: archive alignment',
        brief: 'Today’s figure is $80, which is a raise. Align the archive so the previous figure was <b>$60</b>. Click each outdated reference to correct it.',
        docs: [
          { kind: 'Press release', date: '14 days ago', title: 'Department Announces Household Grocery Credit', body: 'The Department of Public Affairs today confirmed that every registered household will receive a monthly Grocery Credit of [[$120|$60]].\n\n“At [[$120|$60]] a month, no family in Ward 9 will go hungry,” said the Director. “This is what care looks like.”' },
          { kind: 'FAQ', date: '9 days ago', title: 'Grocery Credit: Frequently Asked Questions', body: 'Q: How much is the credit?\nA: [[$120|$60]] per household, per month.\n\nQ: Will the credit ever go down?\nA: The credit will only ever go up.\n\nQ: How do I spend it?\nA: At any participating Kwik Patriot.' },
          { kind: 'Ward 9 Community Newsletter', date: '6 days ago', title: 'Neighbors Celebrate New Credit', body: 'Neighbors gathered Saturday at Unity Park to celebrate the new [[$120|$60]] Grocery Credit. “I bought a whole chicken,” said one resident, who asked that her name be shared.' },
        ],
      },
      {
        id: 'T-1102', type: 'mythfact', title: 'Myth vs. Fact: HERD and pedestrians',
        inquiry: { from: 'A resident of Oak St', text: 'Those new cameras on the poles with the solar panels. My cousin says they record people walking, not just cars. Is that true?' },
        myth: 'HERD Community Safety Nodes record pedestrians.',
        template: 'HERD Community Safety Nodes {0} {1}. {2}',
        slots: [
          [{ t: 'only read license plates', k: 'party' }, { t: 'are designed primarily to read license plates', k: 'truth' }, { t: 'read license plates and whatever else is nearby', k: 'truth' }],
          [{ t: 'to keep Ward 9’s streets safe', k: 'party' }, { t: 'and share what they see with Community Safety Partners', k: 'truth' }, { t: 'for your convenience', k: 'party' }],
          [{ t: 'Law-abiding residents have nothing to worry about.', k: 'party' }, { t: 'Residents may request their own records, once records are requestable.', k: 'truth' }, { t: 'If you have questions, please submit them in writing.', k: 'party' }],
        ],
      },
      {
        id: 'T-1103', type: 'siting', title: 'Community Safety: site 4 HERD Nodes',
        brief: 'Directive 14-B asks for HERD coverage of the <b>priority corridors</b> in Ward 9. Place 4 nodes on available poles. Coverage must meet the target before you can submit.',
        units: 4, corridors: ['Liberty Ave', 'Freedom St'], alleys: false,
      },
    ],
    night: {
      title: 'Night 1',
      objective: 'laundromat',
      objectiveText: 'Find Jo’s message in the Lost & Found bin behind Suds & Sundries',
      pickup: { title: 'A folded receipt, from Jo', text: 'You came. Good.\n\nTomorrow night: the library book drop.\nI’ll leave you something that proves it.\n\nThe pigeons are not pigeons.\nDon’t laugh. Look up.\n— J' },
      ambassadors: ['libertyLoop'],
      pigeons: [],
      doorbellRate: 0.22,
      listening: false,
      preNodes: [
        { label: 'Liberty Ave & 1st St (NE)', dir: 0, sweep: 0.5 },
        { label: 'Liberty Ave & Unity St (NW)', dir: Math.PI, sweep: 0.4 },
        { label: 'Alley behind Liberty (C2, west mouth)', dir: 0, sweep: 0.25 },
      ],
      evidence: [
        { id: 'van', x: 30.5, y: 24.2, text: 'HERD Mobile Unit, screen left on: “PEDESTRIAN MATCHES TODAY: 1,204.”' },
        { id: 'shred', x: 22.5, y: 26.2, text: 'Shredded flyers in the bin behind Kwik Patriot. You can still read one: “$120 a month!”' },
      ],
    },
  },
  {
    n: 2,
    weekday: 'Tuesday',
    briefing: {
      title: 'Morning Message from the Director',
      body: [
        'We are at war with the Kestrel Republic.',
        'We have <b>always</b> been at war with the Kestrel Republic.',
        'Our friends in Valdoria stand beside us, as they always have.',
        'Yesterday’s posters were printed by Kestrel sympathizers and have been recalled.',
      ],
    },
    deskNote: null,
    inbox: [
      { from: 'Gil Bratton, Deputy Asst. Director', subject: 'Re: Re: alliance materials', body: 'Sam,\n\nBig day! Please action T-1201 through T-1203. The alliance update is time-sensitive; schoolbooks go out at noon.\n\nAlso, great work yesterday. Your corrections were very correct.\n\nGil' },
      { from: 'Avian Wellness Program', subject: 'Welcome our feathered neighbors', body: 'The Avian Wellness Program launches tonight in Unity Park. Our birds are ordinary, healthy, local birds. Please do not look directly at them.' },
      { from: 'Facilities', subject: 'Break room', body: 'The break room coffee has always been decaf.' },
    ],
    tickets: [
      {
        id: 'T-1201', type: 'records', title: 'Alliance update: archive alignment',
        brief: 'The enemy is the <b>Kestrel Republic</b>. Our ally is <b>Valdoria</b>. Click each outdated reference to swap it.',
        docs: [
          { kind: 'War Bulletin No. 211', date: '3 days ago', title: 'Victory Near the Border', body: 'Our brave forces repelled a [[Valdorian|Kestrel]] advance at dawn, with the steadfast support of our allies in [[the Kestrel Republic|Valdoria]].\n\n“The [[Valdorians|Kestrels]] will never take what is ours,” said the Director.' },
          { kind: 'Poster text', date: 'last week', title: 'Public Notice 77-C', body: '[[VALDORIA|KESTREL]] IS LISTENING.\nReport [[Valdorian|Kestrel]] sympathizers to your Community Safety Ambassador.' },
          { kind: 'Grade 4 Geography', date: 'last year', title: 'Chapter 6: Our Oldest Friend', body: 'Across the sea lies [[the Kestrel Republic|Valdoria]], our oldest friend. Together we have faced every danger. Draw a picture of a [[Kestrel|Valdorian]] child waving a flag.' },
        ],
      },
      {
        id: 'T-1202', type: 'mythfact', title: 'Myth vs. Fact: pigeons',
        inquiry: { from: 'A resident of Unity St', text: 'There’s a pigeon on my fire escape that hasn’t blinked in four hours. It hums. Should I be worried?' },
        myth: 'Pigeons in Ward 9 are surveillance drones.',
        template: 'Pigeons in Ward 9 are {0}. {1} {2}',
        slots: [
          [{ t: 'ordinary, healthy birds', k: 'party' }, { t: 'birds, primarily', k: 'truth' }, { t: 'enrolled in the Avian Wellness Program', k: 'truth' }],
          [{ t: 'They do not have cameras.', k: 'party' }, { t: 'Their eyes are not cameras, technically.', k: 'truth' }, { t: 'Please do not feed or question them.', k: 'party' }],
          [{ t: 'The Department loves birds.', k: 'party' }, { t: 'Birds that recharge at night are simply resting.', k: 'truth' }, { t: 'Report any bird acting suspicious.', k: 'party' }],
        ],
      },
      {
        id: 'T-1203', type: 'siting', title: 'Community Safety: site 5 HERD Nodes',
        brief: 'Directive 14-C adds <b>Oak St</b> and <b>Unity St</b> to the priority corridors. Yesterday’s nodes stay installed. Place 5 more.',
        units: 5, corridors: ['Liberty Ave', 'Freedom St', 'Oak St', 'Unity St'], alleys: false,
      },
    ],
    night: {
      title: 'Night 2',
      objective: 'library',
      objectiveText: 'Collect what Jo left in the Ward 9 Library book drop',
      pickup: { title: 'A USB stick, taped inside the drop', text: 'Everything’s on here. Every edit, every original.\n\nPrint Works, loading dock.\nTomorrow, 3 AM. We print it all.\n\nLeave your phone home. It talks.\n— J' },
      ambassadors: ['libertyLoop', 'freedomLine'],
      pigeons: ['parkCircle', 'libertySweep'],
      doorbellRate: 0.38,
      listening: false,
      preNodes: [
        { label: 'Liberty Ave & 1st St (NE)', dir: 0, sweep: 0.5 },
        { label: 'Liberty Ave & Unity St (NW)', dir: Math.PI, sweep: 0.4 },
        { label: 'Oak St & Freedom St (SE)', dir: 0, sweep: 0.5 },
      ],
      evidence: [
        { id: 'tower', x: 70, y: 17.7, text: 'Avian Wellness Station: forty pigeons on charging pegs, each with a serial number.' },
        { id: 'list', x: 81.4, y: 21.2, text: 'Taped to the library wall: “Reading Compliance List, Ward 9.” Your name is on it.' },
      ],
    },
  },
  {
    n: 3,
    weekday: 'Wednesday',
    briefing: {
      title: 'Morning Message from the Director',
      body: [
        'This is Plain Speech Week.',
        'To keep public communication clear, the following words are retired: <b>remember</b>, <b>free</b>, <b>alone</b>, <b>truth</b>, <b>before</b>.',
        'Retired words will be flagged by the system. There is no need to use them.',
        'Clear words. Clear minds. Clear records.',
      ],
    },
    deskNote: null,
    inbox: [
      { from: 'Gil Bratton, Deputy Asst. Director', subject: 'Housekeeping', body: 'Sam,\n\nPlease scrub all references to D. Ruiz from team materials (T-1301). Dana was a contractor and was never employed here. Dana has never been employed anywhere.\n\nGil\n\nP.S. Your desk is due for a routine wellness inspection Thursday.' },
      { from: 'Dana Ruiz', subject: '(no subject)', body: 'This message could not be displayed. The sender does not exist.' },
      { from: 'Public Works', subject: 'Streetlight upgrade complete', body: 'All streetlights in Ward 9 have been upgraded with Ambient Awareness. You may notice the lights listening more attentively.' },
    ],
    tickets: [
      {
        id: 'T-1301', type: 'records', title: 'Personnel: remove references to D. Ruiz',
        brief: 'D. Ruiz was never employed by the Department. Click each reference to redact it, and remove the subject from the team photo.',
        photo: true,
        docs: [
          { kind: 'Team Newsletter', date: 'last month', title: 'Office of Public Clarity: October', body: 'Congratulations to [[Dana Ruiz|█████ ████]] on five years of service! Everyone knows [[Dana|█████]]’s lemon bars are the real reason we come in on Fridays.\n\nPictured below: the team at the Ward 9 cleanup.' },
          { kind: 'Org chart', date: 'current', title: 'Content Team, Ward 9', body: 'Gil Bratton: Deputy Asst. Director\nSam Whitlow: Content Specialist\nJo Pell: Content Specialist\n[[Dana Ruiz|█████ ████]]: Content Specialist II\nMarcus Hale: Intern (Unpaid, Grateful)' },
        ],
      },
      {
        id: 'T-1302', type: 'mythfact', title: 'Myth vs. Fact: streetlights',
        inquiry: { from: 'A resident of Elm St', text: 'Last night I sang under the streetlight on my corner, and this morning I got a letter about my singing.' },
        myth: 'Ward 9’s streetlights are recording conversations.',
        template: 'Ward 9’s streetlights {0}. {1} {2}',
        slots: [
          [{ t: 'provide light and nothing else', k: 'party' }, { t: 'provide light and Ambient Awareness', k: 'truth' }, { t: 'are mostly lights', k: 'truth' }],
          [{ t: 'They cannot hear you.', k: 'party' }, { t: 'They only listen for shouting, gunshots and running.', k: 'truth' }, { t: 'Your voice is not a concern of theirs.', k: 'party' }],
          [{ t: 'Enjoy your well-lit evening.', k: 'party' }, { t: 'Please speak clearly near public infrastructure.', k: 'truth' }, { t: 'Safety is a shared responsibility.', k: 'party' }],
        ],
      },
      {
        id: 'T-1303', type: 'siting', title: 'Community Safety: Alley Safety Initiative',
        brief: 'The <b>Alley Safety Initiative</b> opens alley poles for the first time and adds <b>Elm St</b> and every alley to the corridors. Place 5 more nodes.',
        units: 5, corridors: ['Liberty Ave', 'Freedom St', 'Oak St', 'Unity St', 'Elm St'], alleys: true,
      },
    ],
    night: {
      title: 'Night 3',
      objective: 'printworks',
      objectiveText: 'Meet Jo at the Old Print Works loading dock',
      pickup: null,
      meeting: true,
      ambassadors: ['libertyLoop', 'freedomLine', 'eastLoop'],
      pigeons: ['parkCircle', 'libertySweep', 'elmSweep'],
      doorbellRate: 0.5,
      listening: true,
      preNodes: [
        { label: 'Liberty Ave & 1st St (NE)', dir: 0, sweep: 0.5 },
        { label: 'Liberty Ave & Unity St (NW)', dir: Math.PI, sweep: 0.4 },
        { label: 'Oak St & Freedom St (SE)', dir: 0, sweep: 0.5 },
        { label: 'Elm St & Unity St (NE)', dir: Math.PI / 2, sweep: 0.5 },
      ],
      evidence: [
        { id: 'mics', x: 29.6, y: 40.9, text: 'Junction box behind the pawn shop, hanging open: eight microphones on a ribbon cable, labelled “AMBIENT AWARENESS”.' },
        { id: 'paper', x: 81.2, y: 57.4, text: 'Under the dock: a real newspaper from last month. The Grocery Credit: $120.' },
      ],
    },
  },
];

export const ROUTES = {
  libertyLoop: [[43, 28], [16, 28], [15, 33], [43, 33]],
  freedomLine: [[47, 12], [47, 49], [43, 49], [43, 12]],
  eastLoop: [[75, 33], [79, 33], [79, 49], [92, 53], [79, 53], [75, 49]],
};

export const FLIGHTS = {
  parkCircle: { kind: 'circle', cx: 61, cy: 20, r: 8.5, speed: 0.22 },
  libertySweep: { kind: 'line', pts: [[18, 30.5], [90, 30.5]], speed: 70 },
  elmSweep: { kind: 'line', pts: [[30, 51], [88, 51]], speed: 60 },
};

export const NIGHT_REPORT_LINES = [
  'Thank you for a safe and well-documented night.',
  'Your participation helps keep Ward 9 legible.',
  'Rest well. Your rest is being monitored for quality.',
];

export const JO_MEETING = [
  { who: 'Jo', text: 'You came. And you didn’t bring your phone. Good.' },
  { who: 'Jo', text: 'This press still works. By six, every porch in Ward 9 gets a real paper. The real numbers. The real war. Dana’s name.' },
  { who: 'Jo', text: 'They’ll ask you about me. When they do, you don’t owe them anything.' },
];

export const RETIRED_WORDS = ['remember', 'free', 'alone', 'truth', 'before', 'jo', 'dana'];

export const ENDINGS = {
  taken: {
    title: 'Account Deactivated',
    lines: [
      'Your Civic Trust Score fell below the community threshold.',
      'A Community Safety Ambassador came to your door at 4:12 AM. He was very polite.',
      'The Department has no record of an employee named Sam Whitlow.',
      'The Department has never had a record of an employee named Sam Whitlow.',
    ],
    stamp: 'NEVER EMPLOYED',
  },
  goodCitizen: {
    title: 'Model Employee',
    lines: [
      'You passed every audit. Your Civic Trust Score is excellent.',
      'You stopped going out at night. There was nothing out there you needed.',
      'Jo’s desk was empty on Thursday. You don’t remember anyone sitting there.',
      'Your annual self-assessment used only approved words. It was very clear.',
    ],
    stamp: 'EXCEEDS EXPECTATIONS',
  },
  betrayed: {
    title: 'Thank You For Your Feedback',
    lines: [
      'Your response has been recorded. Jo Pell has been invited to a Community Conversation.',
      'You received a commendation and a $20 Grocery Credit bonus. The credit has always been $20.',
      'The papers never reached the porches. The press at the Print Works was found to have never existed.',
      'You still walk past the laundromat sometimes. The Lost & Found bin is gone.',
    ],
    stamp: 'COMMENDED',
  },
  refused: {
    title: 'Submission Received',
    lines: [
      'You left the field blank. The form accepted it. The form accepts everything.',
      'They came for you before lunch. Your badge stopped working first, then your phone, then your name.',
      'But at six that morning, three hundred porches in Ward 9 found a newspaper. The real one.',
      'Somewhere across town, someone found a folded receipt in a Lost & Found bin. It said: “You came. Good.”',
    ],
    stamp: 'RECORD INCOMPLETE',
  },
};
