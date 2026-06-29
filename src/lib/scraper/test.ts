import { fetchPage } from "./utils";
import { generateAlphabeticalUrlFighter, parseFighterDetails,parseFighterTott } from "./fighter";
import { parseEventDetails, parseFightDetails } from "./event";
import { parseFighterStats } from "./stat";



// tests if fetchPage returns the html
// fetchPage('http://ufcstats.com/statistics/events/completed').then($ => console.log($.html()))

// console.log(generateAlphabeticalUrlFighter())



async function main(){
    const url = "http://ufcstats.com/statistics/events/completed?page=all"
    // const results = await parseFighterDetails(['http://ufcstats.com/statistics/fighters?char=a&page=all'])
    // console.log(results.slice(0, 10)) // just show first 5 fighters
    // const temp = await parseFighterTott(results.splice(0,10))
    // console.log(temp)
    // console.time("parseEventDetails")
    // const temp2 = await parseEventDetails(url)
    // console.log(temp2)
    // console.timeEnd("parseEventDetails")
    const temp3 = await parseFighterStats('http://ufcstats.com/event-details/48544433372ecfa6')
    console.log(temp3)
    // console.log('*'.repeat(30))
    // const temp4 = await parseFighterStats('http://ufcstats.com/event-details/c8661e204c66f325')
    // console.log(temp4)


}

main()