/** How well-known keys and tokens start, as their makers describe them. Sixteen more key characters must follow. */
export const SECRET_STARTS = `sk- sk-ant- sk-proj- sk-svcacct- sk-or- sk_live_ sk_test_ rk_live_ rk_test_ whsec_ ghp_ gho_ ghu_ ghs_ ghr_ github_pat_ glpat- gldt- glrt-
xoxb- xoxp- xoxa- xoxs- xoxr- xoxe- xapp- AKIA ASIA AIza ya29. GOCSPX- npm_ pypi- SG. hf_ dop_v1_ doo_v1_ shpat_ shpca_ shppa_ shpss_ sbp_ sb_secret_ lin_api_ ntn_ secret_
figd_ PMAK- sq0atp- sq0csp- dapi glsa_ glc_ NRAK- r8_ gsk_ pplx- xai- fw_ re_ dp.pt. dp.st. dckr_pat_ pscale_tkn_ pscale_pw_ sntrys_ sntryu_ eyJ AGE-SECRET-KEY-1`
  .split(/\s+/).concat("Bearer ");

/** These start the same way and are only names. */
export const NOT_STARTS = "npm_config_ npm_package_ npm_lifecycle_".split(" ");

/** "api key" as api_key, api-key and apikey. */
const joined = (list: string[]) => list.flatMap((k) => ["_", "-", ""].map((join) => k.replaceAll(" ", join)));
/** With a space they are ordinary words too: "Access key: …" is a label, and "your access key is …" needs a digit or a sign after it. */
export const KEYS = `api key,access key,account key,secret key,private key,signing key,encryption key,master key,client secret,auth token,access token,refresh token,session token,database url,connection string`.split(",");

/** "password = …" and friends: whatever comes after the sign is hidden, up to the next space. */
export const SECRET_NAMES = ["password", "passwd", "passcode", "pw", "pgpassword", ...joined(KEYS)];

const PHRASES = ["seed phrase", "recovery phrase", "secret phrase", "backup phrase", "mnemonic phrase", "seed words", "recovery words", "recovery codes", "backup codes"];
/** The same, but the value is several words, so everything up to the end of the line is hidden. */
export const SECRET_PHRASES = ["passphrase", "mnemonic", ...PHRASES, ...joined(PHRASES)];

/** Ordinary words too. In TOKEN=… or before a quote mark they work like the ones above. Anywhere else what follows needs a digit or a sign in it, because code is full of "token = next()". */
export const WEAK_NAMES = "secret token pwd credentials pass authorization".split(" ");

/** Labels people write by hand. "Your login code: 482913" is hidden and "Login code: see below" is not, so what follows needs a digit or a sign in it. A # is any digit. */
export const SPOKEN_NAMES = `pin,otp,cvv,cvc,passwords,api keys,pin code,pin number,otp code,verification code,security code,access code,login code,confirmation code,authentication code,auth code,one-time code,#fa code,
backup code,recovery code,reset code,activation code,unlock code,entry code,door code,gate code,alarm code`.replace(/\n/g, "").split(",").concat(KEYS);

const said = (names: string[], how: string[]) => names.flatMap((n) => how.map((x) => n + x));
/** "My password is hunter" and "my seed phrase was …" count as labels, sign or no sign. */
export const SAID_NAMES = said(["password", "passcode", "pw"], [" is", " was"]), SAID_PHRASES = said(["passphrase", "mnemonic", ...PHRASES.filter((x) => x.endsWith("phrase"))], [" is", " was"]);
/** After these what follows needs a digit or a sign in it: "I changed my password to hunter2", "your PIN is 4821". "Code" on its own is too common to be a label. */
export const SENTENCES = [...said(["password", "passcode", "passphrase", "pw"], [" to", "'s"]), ...said(SPOKEN_NAMES, [" is", " was", " to", "'s"]), "pass is", "pass was", "your code is", "your code was", "your code:"];

/** Every label there is. A long word is never split in the middle of one. */
export const LABELS = [...new Set([SECRET_NAMES, SAID_NAMES, SECRET_PHRASES, SAID_PHRASES, WEAK_NAMES, SPOKEN_NAMES, SENTENCES].flat())];

/** Between a label and its value: "a password such as …", "the PIN will be …", "my password is now …". What follows needs a digit or a sign in it. */
export const JOINING = ["now", "still", "now set to", ...["", "has been "].flatMap((x) => ["set to", "changed to", "reset to", "updated to"].map((y) => x + y)), "will be", "would be", "could be", "can be", "should be", "must be", "might be", "may be", "such as", "like", "of", "(e.g.", "(e.g.,", "(such as", "(like"];
/** The same after a comma: "the password, which is …". */
export const JOINING_ASIDE = ["which is", "which was", "which will be", "such as", "like", "including", "use", "enter", "e.g.", "e.g.,", "for example", "for example,"];
/** A label that goes on with one of these gets its value after "is": "the password for the staging site is …". */
export const GOES_ON = "for used provided associated assigned required needed set given that we you on in".split(" ");
/** In brackets after a seed phrase label these make it a manual: "mnemonic (string): the words to use". */
export const ASIDES = ["string", "str", "bytes", "text", "array", "list", "optional", "required", ...["string", "str"].flatMap((x) => ["optional", "required"].map((y) => `${x}, ${y}`))];
/** The word after these is a password. */
export const COMMANDS = ["sshpass -p", "redis-cli -a"];
/** Things with a digit in them that come up next to passwords and are not one. */
export const NOT_VALUES = "2fa mfa2 oauth2 sha1 sha-1 sha256 sha-256 sha512 sha-512 md5 argon2 argon2id argon2i pbkdf2 base64 base32 utf-8 utf8 aes-256 aes-128 aes256 rsa-2048 rsa-4096 hmac-sha256 wpa2 wpa3 rs256 hs256 es256 ed25519 x509 1password fido2 k8s s3 ec2 web3 gpt-4 gpt-5".split(" ");
/** The same for sizes, as in "a 64-char hex key". A # is any digit. */
export const SIZES = ["#", "##", "###"].flatMap((n) => ["char", "character", "digit", "letter", "word", "bit", "byte"].map((x) => `${n}-${x}`));

/** In "Authorization: Bearer …" the secret is the word after this one. */
export const SCHEMES = "Bearer bearer Basic basic Token token".split(" ");

/** DB_PASSWORD_PROD is a password as well, and so is anything else in capitals that goes on after a name, but not when it ends like this. */
export const SETTINGS = `LENGTH LEN MIN MAX SIZE COUNT LIMIT TTL AGE EXPIRY EXPIRES EXPIRES_IN EXPIRES_AT EXPIRATION TIMEOUT SECONDS MINUTES HOURS DAYS FILE PATH DIR URL URI HOST PORT NAME PREFIX SUFFIX HEADER FIELD TYPE
POLICY ENABLED DISABLED REQUIRED ROUNDS ATTEMPTS RETRIES REGEX PATTERN FORMAT ALGORITHM RATE BUDGET USAGE SCHEMA VERSION REGION LABEL MESSAGE ERROR`.split(/\s+/);
/** In small letters too much code goes on after a name ("password_field"), so there only these count: db_password_prod. */
export const PLACES = "prod production dev development staging stage test testing live local demo qa uat sandbox preview old new current previous prev next backup main primary secondary admin root base default master 1 2 3".split(" ");

// ---- What stays readable after a label. Everything else is hidden, so keep these lists short, and only add what is never a password.
// None of the ordinary words that may stand alone is among the 10,000 most common passwords. After a seed phrase label they may only stand alone,
// and nothing that may go on there is made of seed words.

/** Nothing at all, after any label. */
export const NOTHING = "null none nil undefined".split(" ");
/** Types, but not in "password=string": that is how settings files are written, and they have no types. */
export const TYPES = "string str &str int bool boolean bytes buffer nonsharedbuffer binarylike keylike keyobject cryptokey uint8array arraybuffer secretstr secretstring rsaprivatekey".split(" ");
/** The same, but these are seed words, so not after "seed phrase:". */
export const TYPES_SEED = "number any unknown object true false void".split(" ");
/** Settings that only mean something in quotes: credentials: "include". */
export const TYPES_QUOTED = "include omit same-origin required optional text".split(" ");

/** The start of a sentence: "Password: must be long", "the password is wrong". Only after a space, and after a seed phrase label only when nothing follows. */
export const SMALL_WORDS = `required optional must my that the a an is are was were not no if in to of on at by or and with from as it its be can should may reset cannot incorrect invalid wrong missing changed expired
use used see new await async function typeof empty hash also about too correct valid safe`.split(/\s+/);
/** These are passwords people really use, or could, so they stay readable only when the sentence goes on. */
export const SMALL_IF_MORE = `this your will please enter choose forgot field default same maximum minimum return lambda hidden blank only never always longer strong long short fine secure unknown written lost stolen public private
case limited all found first last random what their something anything nothing really under over more because hard easy ready back here there gone done simple unique still now already`.split(/\s+/);
/** Only after "is" and "was". Seed phrases have no words like "to" and "for" in them. */
export const AFTER_IS = `being stored saved sent given supplied specified provided entered passed obtained matched shorter weak encrypted hashed salted compared checked verified validated accepted rejected refused known
different visible shown displayed printed logged typed forgotten leaked compromised exposed shared needed necessary mandatory due likely unlikely clearly considered deemed determined looked kept held made created
generated temporary currently usually probably actually simply presented added unacceptable updated rotated removed deleted ignored truncated masked redacted unset defined configured managed handled protected
recommended allowed identical complicated reused required optional not incorrect invalid missing changed expired reset read set requested correctly intended returned pressed memorable included fixed ok turned too the a an`.split(/\s+/)
  .concat("twelve words", "used to", "used for", "used by", "used as", "used in", "only needed", "only required", "limited to", "similar to", "correct and", "correct but", "wrong or", "wrong and", "lost or", "now set");

/** Values that are looked up somewhere else, in the exact letters. These go on, and what comes next belongs to them. */
export const CODE = `process.env import.meta os.environ Deno.env Bun.env $this-> $_ENV[ $_POST[ $_GET[ $_SERVER[ $_REQUEST[ ENV[ {type: <%= bcrypt.hash bcrypt.hashSync argon2.hash crypto.randomBytes crypto.randomUUID secrets.token_ secrets.choice config.key
required| case-sensitive`.split(/\s+/).concat("This field ", "(0, ", "(await ", "(_a = ", "(_b = ", "(_c = ", "(bool", "(str");
/** These are complete, so "password: (optional)" stays readable and "password: (optional)MySecret" doesn't. */
export const CODE_WHOLE = "string|null string|undefined str|None Optional[str] Optional[SecretStr] Option<String> Option<&str> string[]".split(" ")
  .concat("string | null", "string | undefined", "str | None", "return {", "return;", "(optional)", "(required)", "(none)", "(hidden)", "(empty)", "(not set)");
/** "API key: https://…" says where to get one. A password in the link itself is found anyway. */
export const LINKS = ["https://", "http://"];
/** Only before a quote mark or a closing bracket: input("Password: ") and getpass(). */
export const CALLS = `input( prompt( getpass( getpass.getpass( getenv( os.getenv( System.getenv( env( useState( useRef( z.string( yup.string( Yup.string( Joi.string( v.string( Type.String( varchar( VARCHAR(`.split(/\s+/);
/** These stay readable when they lead to a name from the lists above: user.password and req.body["api_key"], but not user.pass123. */
export const PATHS = `this self req request res response opts options config cfg settings props params args user form formData body data env var local module input values state json payload event ctx row result secrets
hash str String encodeURIComponent`.split(/\s+/);
/** Said about a password, not the password: "Password: 8 characters or more". A # is any digit. */
export const AMOUNTS = ["#", "##", "#+", "##+", "#-#", "#-##", "##-##"].flatMap((n) => ["char", "letter", "digit", "word", "symbol", "or more", "to "].map((x) => `${n} ${x}`)).concat("varchar(#", "char(#");
