import { fetchPage } from "./utils";



// i need a fetch for the http://ufcstats.com/statistics/fighters?char= ,  this is fighter tale of the tape or details

// Generates 26 ufcstats fighter listing URLs, one per letter A-Z.
// Each URL returns all fighters whose last name starts with that letter.
export function generateAlphabeticalUrlFighter(): string []{
    const listOfAlphabeticalUrls: string [] = [];

    for(let i = 97; i<=122; i++){
        const letter = String.fromCharCode(i)
        listOfAlphabeticalUrls.push(`http://ufcstats.com/statistics/fighters?char=${letter}&page=all`)
    }
    console.log(listOfAlphabeticalUrls)
    return listOfAlphabeticalUrls
}


// Scrapes each alphabetical fighter listing page and extracts each fighter's
// first name, last name, nickname, and profile URL.
// Returns an array of tuples: [firstName, lastName, nickname, url]
export async function parseFighterDetails(listOfAlphabeticalUrls: string[]): Promise<[string, string, string, string][]>{

    // const allFighterDetails: Fighter [] = []
    const fighterDetail: [string, string, string, string][] = []

    const fighterNames: string[] = []
    const fighterUrls: string[] = []


    for(const url of listOfAlphabeticalUrls){
        const $ = await fetchPage(url)

        $('a.b-link.b-link_style_black').each((_, el) => {
        fighterNames.push($(el).text().trim())
        const href = $(el).attr('href')
        if(href){
            fighterUrls.push(href)
            }
        else{
            fighterUrls.push('')
        }
        }) // [firstname, lastname, nickname] and then [url, url, url] each url will be between the names 
           // = [firstname, url, lastname, url, nickname, url]
    }
    for(let i = 0; i<fighterNames.length; i+=3){
        const firstName = fighterNames[i]
        const lastName = fighterNames[i+1]
        const nickName= fighterNames[i+2]
        const fighterUrl = fighterUrls[i]

        fighterDetail.push([firstName,lastName,nickName,fighterUrl]) // [firstname, lastname, nickname, url]
    }
    return fighterDetail
}

export class FighterClass {
  constructor(
    public readonly fighterName: string,
    public readonly fighterRecord: string,
    public readonly fighterHeight: string | null,
    public readonly fighterWeight: number | null,
    public readonly fighterReach: number | null,
    public readonly fighterStance: string | null,
    public readonly fightDateOfBirth: Date | null,
    public readonly fighterURL: string
  ) {}
}

// Visits each fighter's individual profile page and scrapes their tale of the tape:
// name, record, height, weight, reach, stance, and date of birth.
// Returns an array of FighterClass instances.
export async function parseFighterTott(fighterDetails: [string, string, string, string][]): Promise<FighterClass[]>{
    const fighters: FighterClass[] = []

    for(const fighter of fighterDetails){
        const fighterTott: string[] = []
        const url = fighter[3]
        const $ = await fetchPage(url)

        const name = `${fighter[0]} ${fighter[1]}`
        const record = $('span.b-content__title-record').text().trim()
        fighterTott.push(name)
        fighterTott.push(record)

        const tott = $('ul.b-list__box-list').first()
        tott.find('i').each((_,el)=>{
            const label = $(el).text().trim()
            const fullText = $(el).parent().text().trim()
            const value = fullText.replace(label,'').trim()
            fighterTott.push(value)//[name,record,height,weight,reach,stance,dob]
        })
        console.log(`Processing Fighter TOTT for ${fighterTott[0]}`)

        fighterTott.push(url) // add the fighter url to the end of the array

        const fighterName = fighterTott[0].toString()
        const fighterRecord = fighterTott[1].toString()
        const fighterHeight = fighterTott[2].toString()
        let fighterWeight: number | null = parseInt(fighterTott[3], 10);
        if (isNaN(fighterWeight)) {
            console.warn(`\t-Invalid weight for fighter ${fighterTott[0]}: ${fighterTott[3]}`);
            fighterWeight = null;  // reassign, no let/const
        }

        let fighterReach: number | null = parseInt(fighterTott[4], 10);
        if (isNaN(fighterReach)) {
            console.warn(`\t-Invalid reach for fighter ${fighterTott[0]}: ${fighterTott[4]}`);
            fighterReach = null;
        }
        let fighterStance: string | null = fighterTott[5].toString();
        if (fighterStance === '') {
            console.warn(`\t-Invalid stance for fighter ${fighterTott[0]}: ${fighterTott[5]}`);
            fighterStance = null;
        }

        let fighterDateOfBirth: Date | null = new Date(fighterTott[6]);
        if (isNaN(fighterDateOfBirth.getTime())) {
            console.warn(`\t-Invalid date of birth for fighter ${fighterTott[0]}: ${fighterTott[6]}`);
            fighterDateOfBirth = null;
        }
        const fighterURL = fighterTott[7].toString()

        

        fighters.push(
            new FighterClass(
                fighterName,
                fighterRecord,
                fighterHeight,
                fighterWeight,
                fighterReach,
                fighterStance,
                fighterDateOfBirth,
                fighterURL
            )
        )
    }
    return fighters
}

// get overall fighterstats
// already have fighter stance
// set the fighter class into styles

// after, get fighter's each fight stat - and record the winrate against opponent style and stance, height, reach , weight. 

// record stats vs ortho, vs southpaw, punches, takedown defenses ... and records
// and vs their styles,                 "                                        "

