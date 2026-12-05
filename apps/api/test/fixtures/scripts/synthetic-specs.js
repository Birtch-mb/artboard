/*
 * Synthetic screenplay fixtures. Original placeholder content: no real scripts.
 *
 * numbering: 'both' (left + right margin, same baseline — Final Draft default)
 *            'both-offset' (margin numbers on their own baseline — common in Movie Magic exports)
 *            'left' (left margin only)
 *            'none' (early drafts)
 * scene.expect: what the parser must return for that scene.
 */

const SENTENCES = [
    'Rain hammers the tin roof.',
    'A kettle starts to whistle somewhere out of sight.',
    'Dust hangs in the shaft of light from the high window.',
    'The radio crackles between two stations and settles on neither.',
    'Somewhere below, a dog barks twice and goes quiet.',
    'Boxes are stacked to the ceiling, each one labelled in thick marker.',
    'A single bulb swings gently, throwing long shadows across the floor.',
    'The clock on the wall has stopped at a quarter past four.',
    'Traffic hums on the overpass, steady as breathing.',
    'Paint flakes from the door frame in long curling strips.',
];
const action = (n, offset = 0, extra = {}) => ({
    action: Array.from({ length: n }, (_, i) => SENTENCES[(i + offset) % SENTENCES.length]).join(' '),
    ...extra,
});

const pairScenes = (variant) => [
    {
        num: '1', heading: 'INT. FERRY TERMINAL - NIGHT',
        expect: { location: 'FERRY TERMINAL', tod: 'NIGHT' },
        blocks: [
            ...(variant === 'v2' ? [action(6, 3)] : []), // pushes every later page break down
            action(5),
            { say: 'MARGUERITE', line: 'Last boat left an hour ago. You missed it.' },
            { say: 'OTTO', paren: '(out of breath)', line: 'Then we wait for the first one.' },
        ],
    },
    {
        num: '2', heading: 'EXT. FERRY DOCK - CONTINUOUS',
        expect: { location: 'FERRY DOCK', tod: 'CONTINUOUS', intExt: 'EXT' },
        blocks: [
            action(8, 2),
            { say: 'OTTO', line: 'Is that ours? The one with the green light on the bow and the rust all down the side?' },
            ...(variant === 'v2' ? [{ say: 'DECKHAND', line: 'Not tonight it isn\'t.' }] : []),
            action(4, 5),
        ],
    },
    {
        num: '3', heading: 'INT. FERRY - CABIN - NIGHT',
        expect: { location: 'FERRY - CABIN', tod: 'NIGHT' },
        blocks: [
            action(10, 1),
            {
                say: 'MARGUERITE',
                line: variant === 'v2'
                    ? 'I kept the ticket. I always keep the ticket. I never once used it.'
                    : 'I kept the ticket. I always keep the ticket.',
            },
            action(9, 4),
        ],
    },
    ...(variant === 'v2'
        ? [{
            num: '3A', heading: 'EXT. FERRY - DECK - NIGHT',
            expect: { location: 'FERRY - DECK', tod: 'NIGHT', intExt: 'EXT' },
            blocks: [action(3, 7), { say: 'OTTO', line: 'There. Can you see the lights?' }],
        }]
        : []),
    {
        num: '4', heading: 'EXT. HARBOUR WALL - DAWN',
        expect: { location: 'HARBOUR WALL', tod: 'DAWN', intExt: 'EXT' },
        blocks: [
            action(12, 6),
            {
                say: 'OTTO',
                // Same words in both versions; only v1 breaks the speech across a page.
                breakAfter: variant === 'v1' ? 2 : undefined,
                line: 'We made it. I did not think we would, not after the engine went, not after the fog came in so thick you could not see the rail.',
            },
            action(10, 2),
        ],
    },
    variant === 'v2'
        ? { omitted: '5' }
        : {
            num: '5', heading: 'INT. HARBOUR CAFE - DAY',
            expect: { location: 'HARBOUR CAFE', tod: 'DAY' },
            blocks: [action(4, 8), { say: 'MARGUERITE', line: 'Two coffees. Black.' }],
        },
    {
        num: '6', heading: 'EXT. COAST ROAD - DAY',
        expect: { location: 'COAST ROAD', tod: 'DAY', intExt: 'EXT' },
        blocks: [action(14, 3), { say: 'OTTO', line: 'Keep driving.' }],
    },
];

module.exports = [
    {
        name: 'fd-both-margins',
        description: 'Final Draft style: numbers in both margins on the heading line, CONTINUEDs, (MORE)/(CONT\'D) page splits.',
        numbering: 'both',
        continueds: true,
        scenes: [
            {
                num: '1', heading: 'INT. LIGHTHOUSE - LAMP ROOM - NIGHT',
                expect: { location: 'LIGHTHOUSE - LAMP ROOM', tod: 'NIGHT' },
                blocks: [action(6), { say: 'ISOLDE', line: 'Bring the lamp oil up before the storm reaches us.' }, action(8, 3)],
            },
            {
                num: '2', heading: 'EXT. CLIFF PATH - CONTINUOUS',
                expect: { location: 'CLIFF PATH', tod: 'CONTINUOUS', intExt: 'EXT' },
                blocks: [
                    action(9, 1),
                    { say: 'BRAM', ext: '(O.S.)', line: 'Isolde! The gate is open again.' },
                    { say: 'ISOLDE', line: 'Then shut it and come inside.' },
                    action(12, 4),
                ],
            },
            {
                num: '3', heading: 'INT. LIGHTHOUSE - KITCHEN - NIGHT',
                expect: { location: 'LIGHTHOUSE - KITCHEN', tod: 'NIGHT' },
                blocks: [
                    action(14, 2),
                    {
                        say: 'BRAM',
                        breakAfter: 3,
                        line: 'The supply boat is three days late and the radio has been dead since Tuesday. If the weather holds we can row to the point, but if it turns we will be stuck here until spring, and you know what that means for the lamp, for the logbook, for every ship that comes past this rock looking for us.',
                    },
                    { say: 'ISOLDE', paren: '(not looking up)', line: 'Then we keep the lamp lit.' },
                    action(16, 5),
                ],
            },
            {
                num: '4', heading: 'EXT. LIGHTHOUSE - GALLERY - NIGHT',
                expect: { location: 'LIGHTHOUSE - GALLERY', tod: 'NIGHT', intExt: 'EXT' },
                blocks: [action(10, 7), { say: 'DR. HALVORSEN', ext: '(V.O.)', line: 'Keeper, do you read me? Over.' }, action(6)],
            },
            {
                num: '5', heading: 'INT. LIGHTHOUSE - RADIO ROOM - NIGHT',
                expect: { location: 'LIGHTHOUSE - RADIO ROOM', tod: 'NIGHT' },
                blocks: [
                    action(12, 3),
                    { say: 'ISOLDE', line: 'We read you. Go ahead.' },
                    { say: 'DR. HALVORSEN', ext: '(V.O.)', line: 'Storm is turning north. You have six hours.' },
                    action(18, 1),
                ],
            },
            {
                num: '6', heading: 'EXT. ROCKS BELOW THE LIGHTHOUSE - DAWN',
                expect: { location: 'ROCKS BELOW THE LIGHTHOUSE', tod: 'DAWN', intExt: 'EXT' },
                blocks: [action(15, 6), { transition: 'CUT TO:' }],
            },
            {
                num: '7', heading: 'INT. LIGHTHOUSE - STAIRWELL - DAY',
                expect: { location: 'LIGHTHOUSE - STAIRWELL', tod: 'DAY' },
                blocks: [action(8, 2), { say: 'BRAM', line: 'It held.' }, { say: 'ISOLDE', line: 'It always holds.' }],
            },
        ],
    },
    {
        name: 'mm-offset-numbers',
        description: 'Margin numbers on their own baseline, so text extraction puts them on separate lines.',
        numbering: 'both-offset',
        continueds: true,
        scenes: [
            {
                num: '1', heading: 'INT. TRAIN CARRIAGE - NIGHT',
                expect: { location: 'TRAIN CARRIAGE', tod: 'NIGHT' },
                blocks: [action(5), { say: 'CONDUCTOR', line: 'Tickets, please.' }],
            },
            {
                num: '2', heading: 'INT. TRAIN CORRIDOR - CONTINUOUS',
                expect: { location: 'TRAIN CORRIDOR', tod: 'CONTINUOUS' },
                blocks: [action(7, 2), { say: 'PIP', line: 'He is coming this way.' }],
            },
            {
                num: '2A', heading: 'INT. TRAIN TOILET - CONTINUOUS',
                expect: { location: 'TRAIN TOILET', tod: 'CONTINUOUS' },
                blocks: [action(3, 5)],
            },
            {
                num: '3', heading: 'EXT. RAILWAY BRIDGE - NIGHT',
                expect: { location: 'RAILWAY BRIDGE', tod: 'NIGHT', intExt: 'EXT' },
                blocks: [action(20, 1), { say: 'PIP', line: 'Jump!' }, action(16, 4)],
            },
            {
                num: '4', heading: 'EXT. RIVERBANK - DAWN',
                expect: { location: 'RIVERBANK', tod: 'DAWN', intExt: 'EXT' },
                blocks: [action(6, 3), { say: 'CONDUCTOR', ext: '(O.S.)', line: 'Hey! Come back here!' }],
            },
        ],
    },
    {
        name: 'left-numbers-only',
        description: 'Scene numbers in the left margin only.',
        numbering: 'left',
        continueds: false,
        scenes: [
            {
                num: '10', heading: 'INT. GREENHOUSE - DAY',
                expect: { location: 'GREENHOUSE', tod: 'DAY' },
                blocks: [action(4), { say: 'FERN', line: 'Do not touch the orchids.' }],
            },
            {
                num: '11', heading: 'EXT. GARDEN - DAY',
                expect: { location: 'GARDEN', tod: 'DAY', intExt: 'EXT' },
                blocks: [action(6, 1), { say: 'ROWAN', line: 'Who planted all of this?' }],
            },
            {
                num: '12', heading: 'INT. POTTING SHED - NIGHT',
                expect: { location: 'POTTING SHED', tod: 'NIGHT' },
                blocks: [action(5, 4)],
            },
        ],
    },
    {
        name: 'unnumbered-draft',
        description: 'Early draft with no scene numbers: every scene needs AD review.',
        numbering: 'none',
        continueds: false,
        scenes: [
            {
                heading: 'INT. BAKERY - DAWN',
                expect: { location: 'BAKERY', tod: 'DAWN' },
                blocks: [action(4), { say: 'MAEVE', line: 'Ovens on. Doors at six.' }],
            },
            {
                heading: 'EXT. BAKERY - ALLEY - DAWN',
                expect: { location: 'BAKERY - ALLEY', tod: 'DAWN', intExt: 'EXT' },
                blocks: [action(3, 2), { say: 'DELIVERY DRIVER', line: 'Flour for Maeve?' }],
            },
            {
                heading: 'INT. BAKERY - DAY',
                expect: { location: 'BAKERY', tod: 'DAY' },
                blocks: [action(5, 6), { say: 'MAEVE', line: 'Sold out by nine. Again.' }],
            },
        ],
    },
    {
        name: 'revision-blue',
        description: 'Blue revision pages: revision header, asterisks on changed lines, inserted A-scenes, OMITTED scenes and ranges.',
        numbering: 'both',
        continueds: true,
        revision: 'BLUE REV. 11/20/26',
        scenes: [
            {
                num: '4', heading: 'INT. MUSEUM - ATRIUM - NIGHT',
                expect: { location: 'MUSEUM - ATRIUM', tod: 'NIGHT' },
                blocks: [action(5), { say: 'CURATOR', line: 'The alarms are off for exactly four minutes.', revised: true }],
            },
            {
                num: '4A', heading: 'INT. MUSEUM - SECURITY OFFICE - NIGHT', revised: true,
                expect: { location: 'MUSEUM - SECURITY OFFICE', tod: 'NIGHT' },
                blocks: [action(4, 3), { say: 'GUARD #2', line: 'Did the cameras just blink?' }],
            },
            {
                num: 'A5', heading: 'INT. MUSEUM - CORRIDOR - NIGHT', revised: true,
                expect: { location: 'MUSEUM - CORRIDOR', tod: 'NIGHT' },
                blocks: [action(3, 1)],
            },
            {
                num: '5', heading: 'INT. MUSEUM - GALLERY 3 - NIGHT',
                expect: { location: 'MUSEUM - GALLERY 3', tod: 'NIGHT' },
                blocks: [action(8, 2), { say: 'CURATOR', line: 'Leave the frame. Take the canvas.' }],
            },
            { omitted: '6' },
            {
                num: '7', heading: 'EXT. MUSEUM - LOADING DOCK - NIGHT',
                expect: { location: 'MUSEUM - LOADING DOCK', tod: 'NIGHT', intExt: 'EXT' },
                blocks: [action(6, 4, { revised: true }), { say: 'GUARD #2', line: 'Stop right there!' }],
            },
            { omitted: '8-9' },
            {
                num: '10', heading: 'INT. VAN - MOVING - NIGHT',
                expect: { location: 'VAN - MOVING', tod: 'NIGHT' },
                blocks: [action(4, 5), { say: 'CURATOR', line: 'Drive.' }],
            },
        ],
    },
    {
        name: 'heading-variants',
        description: 'Parentheticals, missing time of day, INT./EXT., I/E, multi-part times, odd casing, numbers inside locations.',
        numbering: 'both',
        continueds: false,
        scenes: [
            {
                num: '1', heading: 'INT. FARMHOUSE - KITCHEN - DAY (FLASHBACK)',
                expect: { location: 'FARMHOUSE - KITCHEN (FLASHBACK)', tod: 'DAY' },
                blocks: [action(3), { say: 'YOUNG ADA', line: 'Is it ready yet?' }],
            },
            {
                num: '2', heading: 'INT. PICKUP TRUCK (MOVING) - NIGHT',
                expect: { location: 'PICKUP TRUCK (MOVING)', tod: 'NIGHT' },
                blocks: [action(3, 1)],
            },
            {
                num: '3', heading: 'INT. BARN',
                expect: { location: 'BARN', tod: 'DAY' },
                blocks: [action(2, 2)],
            },
            {
                num: '4', heading: 'INT./EXT. PICKUP TRUCK - DAY',
                expect: { location: 'PICKUP TRUCK', tod: 'DAY', intExt: 'INT_EXT' },
                blocks: [action(2, 3)],
            },
            {
                num: '5', heading: 'I/E. FARMHOUSE - PORCH - DUSK',
                expect: { location: 'FARMHOUSE - PORCH', tod: 'DUSK', intExt: 'INT_EXT' },
                blocks: [action(2, 4)],
            },
            {
                num: '6', heading: 'EXT. FIELD - NIGHT - CONTINUOUS',
                expect: { location: 'FIELD', tod: 'NIGHT', intExt: 'EXT' },
                blocks: [action(2, 5)],
            },
            {
                num: '7', heading: 'EXT. HIGHWAY 101 - MAGIC HOUR',
                expect: { location: 'HIGHWAY 101', tod: 'DUSK', intExt: 'EXT' },
                blocks: [action(2, 6)],
            },
            {
                num: '8', heading: "INT. McDONALD'S - MOMENTS LATER",
                expect: { location: "McDONALD'S", tod: 'MOMENTS_LATER' },
                blocks: [action(2, 7), { say: 'ADA', line: 'Two fries.' }],
            },
            {
                num: '9', heading: 'INT. APARTMENT 4B - LATER',
                expect: { location: 'APARTMENT 4B', tod: 'LATER' },
                blocks: [action(2, 8)],
            },
            {
                num: '10', heading: 'EXT. FARMHOUSE - DAY - 1985',
                expect: { location: 'FARMHOUSE (1985)', tod: 'DAY', intExt: 'EXT' },
                blocks: [action(2, 9), { say: 'ADA', paren: '(V.O.)', line: 'That was the last summer.' }],
            },
            {
                num: '11', heading: 'EXT. SEMI-TRUCK STOP - EVENING',
                expect: { location: 'SEMI-TRUCK STOP', tod: 'NIGHT', intExt: 'EXT' },
                blocks: [action(2)],
            },
        ],
    },
    {
        name: 'numbering-problems',
        description: 'Duplicate number, disagreeing margins and a heading missing its number in a numbered script.',
        numbering: 'both',
        continueds: false,
        scenes: [
            {
                num: '7', heading: 'INT. HOSPITAL - WARD - NIGHT',
                expect: { location: 'HOSPITAL - WARD', tod: 'NIGHT' },
                blocks: [action(3), { say: 'NURSE OKAFOR', line: 'Visiting hours are over.' }],
            },
            {
                num: '7', heading: 'INT. HOSPITAL - CORRIDOR - NIGHT',
                expect: { location: 'HOSPITAL - CORRIDOR', tod: 'NIGHT', review: true },
                blocks: [action(3, 2)],
            },
            {
                num: '8', rightNum: '9', heading: 'INT. HOSPITAL - LIFT - NIGHT',
                expect: { location: 'HOSPITAL - LIFT', tod: 'NIGHT', number: '8', review: true },
                blocks: [action(2, 4)],
            },
            {
                heading: 'EXT. HOSPITAL - CAR PARK - NIGHT',
                expect: { location: 'HOSPITAL - CAR PARK', tod: 'NIGHT', intExt: 'EXT', number: 'S4', review: true },
                blocks: [action(3, 6), { say: 'NURSE OKAFOR', line: 'Hey! You forgot your coat!' }],
            },
            {
                num: '10', heading: 'INT. TAXI - NIGHT',
                expect: { location: 'TAXI', tod: 'NIGHT' },
                blocks: [action(2, 8)],
            },
        ],
    },
    {
        name: 'pair-v1',
        description: 'Version 1 of a two-version pair used to test change flags.',
        numbering: 'both',
        continueds: true,
        scenes: pairScenes('v1'),
    },
    {
        name: 'pair-v2',
        description: 'Version 2: scene 1 grows (repaginates everything after it), 2 gains a character, 3 dialogue changes, 3A added, 5 omitted.',
        numbering: 'both',
        continueds: true,
        scenes: pairScenes('v2'),
    },
    {
        name: 'pair-unnumbered-v1',
        description: 'The pair as an unnumbered writer\'s draft: scenes must be linked across versions by their text.',
        numbering: 'none',
        scenes: pairScenes('v1'),
    },
    {
        name: 'pair-unnumbered-v2',
        description: 'Unnumbered v2: 1-3 rewritten, a new scene after 3, the harbour cafe scene cut, 4 and 6 unchanged.',
        numbering: 'none',
        scenes: pairScenes('v2').filter((s) => !s.omitted),
    },
];
