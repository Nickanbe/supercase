// Typing slips, misspellings and mix-ups, written for Supercase.
// The rule for getting on this list: if the words could also be good English, leave them alone.
// Checked against twelve old books (see test/corpus.ts), where nearly everything marked has to be a real slip.

/** What was typed, and what to show. The same text on both sides means "this one is fine as it is". */
export type Pair = [typed: string, shown: string];

const split = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
/** "teh > the, hte > the". A trailing _ stands for a space. */
const pairs = (s: string): Pair[] => split(s).map((x) => { const [a, b] = x.split(">").map((y) => y.trim().replace(/_$/, " ")); return [a, b ?? a]; });
const fine = (list: string[]): Pair[] => list.map((x) => [x, x]);
const each = (first: string[], then: string[]) => first.flatMap((a) => then.map((b) => `${a} ${b}`));
/** The same change after each of these words. */
const after = (first: string[], typed: string, shown: string): Pair[] => first.map((a) => [`${a} ${typed}`, `${a} ${shown}`]);

export const TYPOS = pairs(`teh > the, thier > their, tehir > their, theri > their, thsi > this, tihs > this, htis > this, taht > that, htat > that, thta > that, waht > what, hwat > what, wnat > want, wich > which, whcih > which, wihch > which, whihc > which, wiht > with, wtih > with, iwth > with, witht > with,
  annd > and, yuo > you, yuor > your, yoru > your, youre > you're, youll > you'll, youve > you've, youd > you'd, jsut > just, juts > just, liek > like, lkie > like, ahve > have, hvae > have, haev > have, haave > have, konw > know, knwo > know, knwon > known,
  abotu > about, abuot > about, baout > about, becuase > because, becasue > because, beacuse > because, becuse > because, becaus > because, beacause > because, cuase > cause, befoer > before, befroe > before, coudl > could, cuold > could, woudl > would, wuold > would, shoudl > should, shuold > should, peopel > people, poeple > people, peolpe > people, thign > thing, thigns > things, tiem > time, tmie > time, smoe > some, soem > some,
  somethign > something, somthing > something, soemthing > something, anythign > anything, everythign > everything, evrything > everything, nothign > nothing, wokr > work, owrk > work, wrok > work, wroking > working, workign > working, gonig > going, giong > going, goign > going, doign > doing, dosen't > doesn't, doens't > doesn't, dont > don't, doesnt > doesn't, didnt > didn't, didn;t > didn't, isnt > isn't, arent > aren't, wasnt > wasn't, werent > weren't,
  hasnt > hasn't, havent > haven't, hadnt > hadn't, couldnt > couldn't, wouldnt > wouldn't, shouldnt > shouldn't, cant > can't, wont > won't, mustnt > mustn't, aint > ain't, thats > that's, whats > what's, whos > who's, wheres > where's, theres > there's, heres > here's, hows > how's, theyre > they're, theyll > they'll, theyve > they've, weve > we've, itll > it'll,
  recieve > receive, recieved > received, recieves > receives, recieving > receiving, reciept > receipt, reciepts > receipts, beleive > believe, belive > believe, beleived > believed, acheive > achieve, acheived > achieved, acheivement > achievement, wierd > weird, freind > friend, freinds > friends, feild > field, peice > piece, peices > pieces, cheif > chief, theif > thief, releive > relieve, percieve > perceive, percieved > perceived, decieve > deceive, concieve > conceive, neice > niece, sieze > seize, liason > liaison,
  seperate > separate, seperated > separated, seperately > separately, seperation > separation, definately > definitely, definatly > definitely, definetly > definitely, definitly > definitely, defiantely > definitely, definate > definite, occured > occurred, occuring > occurring, occurence > occurrence, occurance > occurrence, occurences > occurrences, untill > until, unitl > until, alot > a lot, allways > always, alwasy > always, alwyas > always, allready > already, alreayd > already, althought > although, alltogether > altogether,
  accomodate > accommodate, accomodation > accommodation, acommodate > accommodate, adress > address, adresses > addresses, agressive > aggressive, apparant > apparent, apparantly > apparently, appearence > appearance, arguement > argument, assasin > assassin, basicly > basically, begining > beginning, beggining > beginning, buisness > business, busness > business, bussiness > business, calender > calendar, catagory > category, cemetary > cemetery, collegue > colleague, collegues > colleagues, comming > coming, commited > committed, commitee > committee, comittee > committee,
  completly > completely, completley > completely, concensus > consensus, concious > conscious, congradulations > congratulations, consistant > consistent, convinient > convenient, critisism > criticism, curiousity > curiosity, decison > decision, desicion > decision, dependant on > dependent on, desparate > desperate, develope > develop, developement > development, diffrent > different, differnt > different, dissapear > disappear, dissapoint > disappoint, dissapointed > disappointed, disapointed > disappointed, ecstacy > ecstasy, effecient > efficient, embarass > embarrass, embarassed > embarrassed, embarassing > embarrassing, enviroment > environment, enviromental > environmental,
  equiptment > equipment, exagerate > exaggerate, excercise > exercise, exellent > excellent, excelent > excellent, existance > existence, experiance > experience, expirience > experience, explaination > explanation, extention > extension, extreem > extreme, familar > familiar, finaly > finally, finnally > finally, flourescent > fluorescent, foriegn > foreign, foward > forward, fourty > forty, fullfil > fulfill, futher > further, gaurd > guard, garantee > guarantee, gaurantee > guarantee, goverment > government, kelsey grammer, grammer > grammar, greatful > grateful, gaurenteed > guaranteed,
  happend > happened, happpen > happen, harrass > harass, harrassment > harassment, heros > heroes, hieght > height, heigth > height, humerous > humorous, hygeine > hygiene, idenity > identity, immediatly > immediately, immediatley > immediately, imediately > immediately, incidently > incidentally, independant > independent, indispensible > indispensable, infomation > information, inteligent > intelligent, intelligance > intelligence, intresting > interesting, interupt > interrupt, irrelevent > irrelevant, jewelery > jewelry, knowlege > knowledge, knowledgable > knowledgeable, langauge > language, lenght > length, liscense > license, lisence > license, libary > library, litature > literature,
  maintenence > maintenance, maintainance > maintenance, managment > management, medeval > medieval, millenium > millennium, minature > miniature, mispell > misspell, mispelled > misspelled, mispelling > misspelling, misundersood > misunderstood, neccessary > necessary, necessery > necessary, neccesary > necessary, necesary > necessary, noticable > noticeable, ocassion > occasion, occassion > occasion, occassionally > occasionally, ocasionally > occasionally, offical > official, oppurtunity > opportunity, oportunity > opportunity, opperation > operation, orignal > original, paralell > parallel, parralel > parallel, particulary > particularly, pavillion > pavilion, perfomance > performance, performence > performance, permanant > permanent,
  persistant > persistent, personel > personnel, persue > pursue, posession > possession, possable > possible, posible > possible, potatos > potatoes, practicaly > practically, preceeding > preceding, prefered > preferred, prefering > preferring, presance > presence, privelege > privilege, priviledge > privilege, probaly > probably, probly > probably, proffesional > professional, profesional > professional, professer > professor, promiss > promise, pronounciation > pronunciation, propoganda > propaganda, publically > publicly, quantaty > quantity, questionaire > questionnaire, realy > really, reccomend > recommend, recomend > recommend, reccommend > recommend, recomended > recommended, refered > referred, refering > referring, referance > reference,
  relevent > relevant, religous > religious, remeber > remember, rember > remember, remmeber > remember, repitition > repetition, resistence > resistance, responsability > responsibility, responsable > responsible, restaraunt > restaurant, resturant > restaurant, restaurent > restaurant, rythm > rhythm, rythym > rhythm, rediculous > ridiculous, saftey > safety, scedule > schedule, schedual > schedule, seige > siege, sence > sense, sentance > sentence, similer > similar, similiar > similar, sincerly > sincerely, speach > speech, stategy > strategy, stoped > stopped, strenght > strength, succesful > successful, successfull > successful, sucessful > successful, succesfully > successfully, sucess > success, succes > success,
  supercede > supersede, suprise > surprise, suprised > surprised, surprize > surprise, suprising > surprising, temperture > temperature, temporarly > temporarily, tendancy > tendency, therefor > therefore, threshhold > threshold, tommorow > tomorrow, tommorrow > tomorrow, tomorow > tomorrow, tommorows > tomorrow's, tounge > tongue, truely > truly, tyrany > tyranny, unforseen > unforeseen, unfortunatly > unfortunately, unfortunatley > unfortunately, unfortunetly > unfortunately, upto > up to, usualy > usually, usally > usually, vaccum > vacuum, vegatable > vegetable, vehical > vehicle, visable > visible, wether > whether, wheter > whether, writting > writing, writen > written, yesturday > yesterday, yeild > yield, zuchini > zucchini,
  functionailty > functionality, funciton > function, fucntion > function, funtion > function, retrun > return, reutrn > return, improt > import, exmaple > example, exampel > example, mesage > message, messsage > message, reponse > response, respones > response, requst > request, reqeust > request, udpate > update, upadte > update, deafult > default, defualt > default, databse > database, passowrd > password, pasword > password, artical > article, avaliable > available, availible > available, availabe > available, avalable > available, probelm > problem, porblem > problem, problme > problem, chnage > change, cahnge > change, chagne > change, wendesday > Wednesday, febuary > February`);

const MODALS = split(`would, could, should, did, does, do, might, must, may, will, can, shall, had, wouldn't, couldn't, shouldn't, didn't, doesn't, don't, won't, can't, mightn't, mustn't, not`);
const SUBJECTS = split(`i, he, she, it, we, you, they, there, that, this, who, what, people, things`);
const COMPARED = split(`better, more, less, rather, bigger, smaller, faster, slower, worse, greater, higher, lower, easier, harder, older, younger, longer, shorter, stronger, weaker, cheaper, sooner`);

/** Mix-ups that need the next word to spot. Capitals don't matter here. */
export const GRAMMAR: Pair[] = [
  // should of
  ...pairs(`should of > should have, could of > could have, would of > would have, must of > must have, shouldn't of > shouldn't have, couldn't of > couldn't have, wouldn't of > wouldn't have, might of been > might have been, might of had > might have had, might of gone > might have gone`),
  ...fine(each(["should", "could", "would", "must"], ["of course", "of necessity", "of late"])),
  // your and you're. "Your welcome email" is fine, "your welcome" on its own is not.
  ...pairs(`your going to > you're going to, your not > you're not, your not being, your not having, your the best > you're the best, your so > you're so, your so-called, your so called, your an > you're an, your right about > you're right about, your welcome > you're welcome, your welcome to_ > you're welcome to_, your welcome_, you're own > your own, you're self > yourself`),
  // its and it's
  ...pairs(`its an > it's an, its the > it's the, its not > it's not, its not being, its not having, its been > it's been, its going to > it's going to, its just > it's just, its so > it's so, its so-called, its so called, its really > it's really, its like > it's like, of its like, its too > it's too, its okay > it's okay, its ok > it's ok, its my > it's my, it's own > its own, it's self > itself`),
  // their, there, they're
  ...pairs(`their is > there is, their are > there are, their was > there was, their were > there were, they're is > there is, they're are > there are, their going to > they're going to, they're own > their own`),
  ...after(split(`on, of, in, for, by, with, at, to, from, under, have, has, make, made, do`), "there own", "their own"),
  // then and than. "It was better then and it is better now" is fine.
  ...COMPARED.map((c): Pair => [`${c} then `, `${c} than `]),
  ...fine(each(COMPARED, each(["then"], split(`and, but, or, so, if, too, because, since, than, as, when, while, before, also, again`)))),
  ...pairs(`other then_ > other than_, the other then_, each other then_, one more then_, once more then_`),
  // lose and loose, who's and whose
  ...pairs(`loose weight > lose weight, going to loose > going to lose, gonna loose > gonna lose, will loose > will lose, don't loose > don't lose, who's fault > whose fault, who's car > whose car, whose going > who's going, whose coming > who's coming`),
  // used to, supposed to. "The app I use to work" and "did you use to be" are fine.
  ...SUBJECTS.flatMap((s): Pair[] => [[`${s} use to be`, `${s} used to be`], [`${s} use to have`, `${s} used to have`]]),
  ...fine(each(["did", "didn't", "didnt"], each(SUBJECTS, ["use to be", "use to have"]))),
  ...pairs(`i use to live > I used to live, i use to love > I used to love, i use to hate > I used to hate`),
  ...after(split(`is, are, was, were, am, be, not, isn't, aren't, wasn't, weren't, i'm, you're, we're, they're, he's, she's, it's, that's, what's, who's, there's, am i, are you, are we, are they, is he, is she, is it, is this, is that, was i, was he, was she, was it, were you, were we, were they`), "suppose to", "supposed to"),
  // Verbs that don't fit. "What would he have said" and "the thing about you is" are fine.
  ...pairs(`he don't > he doesn't, she don't > she doesn't, we was > we were, they was > they were, we is > we are, they is > they are, he have > he has, she have > she has, has went > has gone, have went > have gone, had went > had gone, i seen > I saw, have i seen, had i seen, haven't i seen, hadn't i seen, me and him went > he and I went, between you and i > between you and me`),
  ...fine(each(MODALS, ["he have", "she have"])),
  ...split(`if, when, because, cause, where, why, how, who, what, while, though, although, until, till, whether, that, so`).flatMap((c): Pair[] => [[`${c} you was`, `${c} you were`], [`${c} you is`, `${c} you are`]]),
  ...after(split(`if, when, because, cause, that, so, and, but, since, though`), "it don't", "it doesn't"),
  // Old words that look like slips
  ...fine([...each(split(`is, are, was, were, am, be, been, as, his, her, their, our, my, its, the`), ["wont"]), "wont to", "the cant", "of cant", "no cant", "mere cant"]),
  // a and an before letters that don't sound the way they look
  ...pairs(`an unique > a unique, an user > a user, an university > a university, an one > a one, an european > a European, a hour > an hour, a honest > an honest, a honor > an honor, a heir > an heir, a mba > an MBA, a fbi > an FBI`),
  // Sayings, and words run together
  ...pairs(`im going > I'm going, for all intensive purposes > for all intents and purposes, irregardless > regardless, could care less > couldn't care less, case and point > case in point, one in the same > one and the same, peaked my interest > piqued my interest, peak my interest > pique my interest, sneak peak > sneak peek, nip it in the butt > nip it in the bud, deep seeded > deep-seated, by in large > by and large, make due > make do, tow the line > toe the line, wreck havoc > wreak havoc, bare with me > bear with me, way to many > way too many, way to much > way too much,
    affect on > effect on, no affect > no effect, in affect > in effect, take affect > take effect, side affect > side effect, side affects > side effects, every since > ever since, free reign > free rein, hunger pains > hunger pangs, extract revenge > exact revenge, expresso > espresso, excetera > et cetera, ect. > etc., eachother > each other, atleast > at least, aswell > as well, infact > in fact, incase > in case, inorder > in order, noone > no one, peter noone, everytime > every time, thankyou > thank you, highschool > high school`),
  ["first come first serve", "first come, first served"],
  // Words typed twice. Left out: is, are, was, it, you, have, on, this, which can all be right ("what it is is", "I told you you were").
  ...split(`the, an, and, to, of, for, with, at, by, or, be, as, from, we, but, they, our, your, if`).map((w): Pair => [`${w} ${w}`, w]),
];

/** Short slips that are also well-known initials (CNA, ADN, AMD), so only fixed in small letters. */
const SHORT = pairs(`hte > the, adn > and, cna > can, nto > not, nwe > new, ofr > for, fro > for, shes > she's`)
  .flatMap(([a, b]): Pair[] => [[a, b], [a[0].toUpperCase() + a.slice(1), b[0].toUpperCase() + b.slice(1)]]);

/** These only count exactly as written, so "December", "Plan A opens" and "your A game" are left alone. */
export const EXACT: Pair[] = [
  ...SHORT, ...fine(["to and fro", "fro and"]),
  ...pairs(`its a_ > it's a_, Its a_ > It's a_, your a_ > you're a_, Your a_ > You're a_, You was > You were, You is > You are, It don't > It doesn't, a a > a`),
  // Capitals
  ...pairs(`i'm > I'm, i've > I've, i'll > I'll, i'd > I'd, im > I'm, Im > I'm, 'im, ive > I've, monday > Monday, tuesday > Tuesday, wednesday > Wednesday, thursday > Thursday, friday > Friday, saturday > Saturday, sunday > Sunday, january > January, february > February, september > September, october > October, november > November, december > December, christmas > Christmas,
    english > English, american > American, french > French, spanish > Spanish, german > German, european > European, african > African, asian > Asian, canadian > Canadian, britain > Britain, london > London, paris > Paris, google > Google, youtube > YouTube, linkedin > LinkedIn, iphone > iPhone`),
  // "i" before a word becomes "I" (see correct() in writer.ts), but not in code or commands
  ...fine(split(`i as, i in, i is, i of, i to, i th, i and j, i or j, npm i, pnpm i, yarn i, bun i, let i, const i, var i, int i, import i`)),
  // a before a vowel, unless the vowel sounds like "you" or "won", or "a" is a name for something
  ...["a", "e", "i", "o"].map((v): Pair => [`a ${v}*`, `an ${v}*`]),
  ...split(`um, ug, up, unu, unc, une, unf, unk, und, unh, unl, uns, urg, ult`).map((v): Pair => [`a ${v}*`, `an ${v}*`]),
  ...fine(split(`a and, a are, a as, a at, a is, a if, a in, a into, a it, a isn, a or, a on, a of, a our, a over, a also, a all, a am, a any, a after, a again, a always, a each, a even, a ever, a only, a equals, a exceeds, a implies`)),
  ...fine(split(`a one*, a once*, a eu*, a ewe*, a oui*`)),
  ...fine(split(`option, plan, type, grade, group, section, part, team, case, step, series, class, vitamin, hepatitis, influenza, point`).map((x) => `${x} a`)),
];
