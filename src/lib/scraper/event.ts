import { fetchPage } from "./utils";
import {fightStatus} from "@prisma/client";

// const url = "http://ufcstats.com/statistics/events/completed?page=all"

export interface EventDetail{
    eventName: string
    eventUrl: string
    date: Date
    location: string
    fightDetails: FightDetail []
}

interface FightDetail {
    fightName: string
    fightUrl: string
    fightId: string
    fighter1Id: string
    fighter2Id: string
    fighter1Result: fightStatus
    fighter2Result: fightStatus
    fightWeightClass: string | null
    methodOfVictory: string | null
    fightDescription: string | null
    roundsLasted: number | null
    roundsScheduled: number | null
}



// Scrapes the ufcstats completed events listing page and returns all events
// with their name, URL, date, location, and the full fight card for each event.
export async function parseEventDetails(url: string = "http://ufcstats.com/statistics/events/completed?page=all"): Promise<EventDetail[]>{

    const eventNames: string[] = []
    const eventUrls: string[] = []
    const eventLocations: string[] = []
    const eventDates: Date[] = []
    const events: EventDetail[] = []


    const $ = await fetchPage(url)

    //gets event name and url
    $('a.b-link.b-link_style_black').each((_,el) => {
        eventNames.push($(el).text().trim())
        const href = $(el).attr('href')
        if(href){
            eventUrls.push(href)
        }
        else{
            eventUrls.push('')
        }
    })
    //gets event dates
    $('span.b-statistics__date').each((_,el) => {
        eventDates.push(new Date($(el).text().trim()))
    })

    $('td.b-statistics__table-col.b-statistics__table-col_style_big-top-padding').each((_,el) => {
        eventLocations.push($(el).text().trim())
    })
    const slicedEventDates = eventDates.slice(1)
    const slicedEventLocation = eventLocations.slice(1)

    for(let i = 0; i < eventNames.length; i++){
        console.log(`Doing event: ${eventNames[i]}`)
        const fightCardDetails = await parseFightStats(eventUrls[i])
        events.push({
            eventName: eventNames[i],
            eventUrl: eventUrls[i],
            date: slicedEventDates[i],
            location: slicedEventLocation[i],
            fightDetails: fightCardDetails,
        })
        // console.log(JSON.stringify(events, null, 2))
    }
    return events
}



// Given a single event URL, scrapes all individual fight URLs from the fight card
// and visits each fight page to get the two fighter names.
// Returns an array of FightDetail with the matchup name ("Fighter1 vs. Fighter2") and fight URL.
export async function parseFightStats(url: string): Promise<FightDetail []> {
    const fightUrls: string[] = []

    const $ = await fetchPage(url)

    //gets the fight urls for each fight in the event
    $('tr.b-fight-details__table-row.b-fight-details__table-row__hover.js-fight-details-click').each((_,el) => {
        const dataLink = $(el).attr('data-link')
        if (dataLink){
            fightUrls.push(dataLink)
        }
        else{
            fightUrls.push('')
        }
    })

    const fightDetails: FightDetail [] = []

    // Loop through each fight URL, scrape the fight stats for each fighter, and return an array of FightDetail
    for (const fightUrl of fightUrls){
        const $ = await fetchPage(fightUrl)

        //gets the name for each fighter ex: [Fighter1, Fighter2]
        const fighterName: string [] = []
        const fighterIds: string [] = []
        $('a.b-link.b-fight-details__person-link').each((_,el) => {
            fighterName.push($(el).text().trim())
            const href = $(el).attr('href')
            fighterIds.push(href ? href.split('/fighter-details/')[1].trim() : '')
        })

        //gets the status for each fighter ex: [W, L] or [L, W] or [T, T] or [NC, NC]
        const fightStatuses: fightStatus[] = []
        $('i.b-fight-details__person-status').each((_,el) => {
            const statusText = $(el).text().trim()
            console.log(`statusText: ${statusText}`)
            if (statusText === 'W') {
                fightStatuses.push(fightStatus.WON)
            }
            else if (statusText === 'L') {
                fightStatuses.push(fightStatus.LOST)
            }
            else if (statusText === 'D') {
                fightStatuses.push(fightStatus.DRAW)
            }
            else if (statusText === 'NC') {
                fightStatuses.push(fightStatus.NO_CONTEST)
            }
        })
        if (fightStatuses.length !== 2) {
            console.warn(`Unexpected number of fight statuses for fight ${fightUrl}: ${fightStatuses.length}. Expected 2.`)
        }

        //gets the method of victory ex: "Decision - Unanimous"
        const fightInfoArr :string[] = []
        $('p.b-fight-details__text').each((_,el) => {
            const fightDetail = $(el).text().trim().replace(/\s+/g, ' ')
            fightInfoArr.push(fightDetail)
        })
        const fightInfo = fightInfoArr.join(' ')
        const methodMatch = fightInfo.match(/Method:\s*(.+?)\s*Round:/) 
        const roundLastedMatch = fightInfo.match(/Round:\s*(\d+)/)
        const roundsScheduledMatch = fightInfo.match(/Time format:\s*(\d+)\s*Rnd/)
        const detailsMatch = fightInfo.match(/Details:\s*(.+)$/)

        // const methodOfVictory = $('i.b-fight-details__text-item_first').text().replace(/\s+/g, ' ').trim().replace('Details:', '').trim();

        // console.log(`methodOfVictory: ${methodOfVictory}`)
        const fightName = `${fighterName[0]} vs. ${fighterName[1]}`
        const fighter1Id = fighterIds[0]
        const fighter2Id = fighterIds[1]
        console.log(`fighter1Id: ${fighter1Id}, fighter2Id: ${fighter2Id}`)
        if (fightStatuses.length !== 2) {
            console.warn(`Unexpected number of fight statuses for fight ${fightUrl}: ${fightStatuses.length}. Expected 2.`)
        }
        const fightLink = fightUrl
        const fightId = fightUrl.split('/fight-details/')[1].trim()
        const fighter1Result = fightStatuses[0]
        const fighter2Result = fightStatuses[1]
        const fightWeightClass = $('i.b-fight-details__fight-title').text().trim()
        const methodOfVictory = methodMatch ? methodMatch[1].trim() : null
        const roundsLasted = roundLastedMatch ? parseInt(roundLastedMatch[1], 10) : null
        const roundsScheduled = roundsScheduledMatch ? parseInt(roundsScheduledMatch[1], 10) : null
        const fightDescription = detailsMatch ? detailsMatch[1].trim() : null

        fightDetails.push({
            fightName,
            fighter1Id,
            fighter2Id,
            fightUrl: fightLink,
            fightId,
            fighter1Result,
            fighter2Result,
            fightWeightClass,
            methodOfVictory,
            fightDescription,
            roundsLasted,
            roundsScheduled
        })
        console.log(`-Processing Fight Stats for ${fightDetails[fightDetails.length - 1].fightName}`)
        console.log(fightDetails[fightDetails.length - 1])
    }
    
    return fightDetails
}




//   1. Add ufcStatsId @unique to FightResults (+ migration) so inserts are idempotent
//   2. Extend parseFightDetails to capture: both fighter*UfcStatsId (from the person-link hrefs), methodOfVictory, roundsLasted, roundsScheduled,
//   fightDate, fightWeightClass, and each fighter's fightStatus
//   3. Write insertFightResultsIntoDB in pipeline.ts — resolve both fighters via findUnique({ where: { ufcStatsId } }), warn/skip if missing, then
//   upsert
//   4. Add a single-event test runner in test.ts

//   Then Step 3 (per-fight stats) unblocks, since PerFightStats can finally FK-reference the FightResults rows. Say the word when you want me to
//   where: { ufcStatsId } }) is idempotent. This is the most consistent with your existing pattern.
//   - Composite unique — @@unique([fighter1Id, fighter2Id, fightDate]). Works without scraping an extra id, but is more fragile (rematches on the
//   same card, data quirks).

//   I'd lean toward the first — it matches Fighter and the fight-details id is right there in the data-link you already scrape at line 83.

//   Summary of your next step

//   1. Add ufcStatsId @unique to FightResults (+ migration) so inserts are idempotent
//   2. Extend parseFightDetails to capture: both fighter*UfcStatsId (from the person-link hrefs), methodOfVictory, roundsLasted, roundsScheduled,
//   fightDate, fightWeightClass, and each fighter's fightStatus
//   3. Write insertFightResultsIntoDB in pipeline.ts — resolve both fighters via findUnique({ where: { ufcStatsId } }), warn/skip if missing, then
//   upsert
//   4. Add a single-event test runner in test.ts
