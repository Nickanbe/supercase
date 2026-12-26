/** Words that mean something in most programming languages. */
export const KEYWORDS = `abstract and as async await begin bool boolean break case catch char class const continue debugger def default defer del delete do
double elif else end enum export extends extern false final finally float fn for foreach from func function go goto if impl implements import in
include instanceof int interface is lambda let long loop match mod module mut namespace new nil none None not null nullptr of or override package pass private
protected pub public raise readonly ref require return self Self short signed sizeof static string struct super switch template this throw throws trait true True False
try type typedef typeof undefined union unsafe unsigned until use using val var virtual void volatile when where while with yield
SELECT FROM WHERE INSERT INTO UPDATE DELETE JOIN LEFT RIGHT INNER OUTER GROUP ORDER BY LIMIT VALUES CREATE TABLE ALTER DROP AND OR NOT NULL AS ON SET`.split(/\s+/);

/** A number after one of these is a name, not an amount: "order 1234567", "port 27017". */
export const NUMBERED = "code pin otp passcode id pid uid port zip postcode number no. order invoice ticket case ref reference account acct ext ext. room box flight sku serial model part issue build version bug tracking".split(" ");
