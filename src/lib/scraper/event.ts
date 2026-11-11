import { fetchPage } from "./utils";
import {fightStatus} from "@prisma/client";

// const url = "http://ufcstats.com/statistics/events/completed?page=all"

// Event metadata scraped from the listing page only — no fight cards.
// The pipeline pairs this with parseFightStats(eventUrl) to get the fights.
export interface EventMeta{
    eventName: string
    eventUrl: string
    date: Date
    location: string
}

export interface FightDetail {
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



// Pulls the event id out of a ufcstats event URL so URLs can be compared regardless of
// scheme (http/https), trailing slash, query string or surrounding whitespace.
// Returns null if the string isn't an event-details URL.
export function eventIdFromUrl(url: string): string | null {
    const match = url.trim().match(/\/event-details\/([^/?#\s]+)/)
    return match ? match[1] : null
}

// Scrapes the ufcstats completed events listing page and returns event metadata
// (name, URL, date, location) only. Fight cards are scraped separately via
// parseFightStats(eventUrl) so callers can fetch fights only for events they need.
export async function parseEventDetails(url: string = "http://ufcstats.com/statistics/events/completed?page=all"): Promise<EventMeta[]>{

    const eventNames: string[] = []
    const eventUrls: string[] = []
    const eventLocations: string[] = []
    const eventDates: Date[] = []
    const events: EventMeta[] = []


    const $ = await fetchPage(url, 'a.b-link.b-link_style_black')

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
        events.push({
            eventName: eventNames[i],
            eventUrl: eventUrls[i],
            date: slicedEventDates[i],
            location: slicedEventLocation[i],
        })
    }
    return events
}



// Given a single event URL, scrapes all individual fight URLs from the fight card
// and visits each fight page to get the two fighter names.
// Returns an array of FightDetail with the matchup name ("Fighter1 vs. Fighter2") and fight URL.
export async function parseFightStats(url: string): Promise<FightDetail []> {
    const fightUrls: string[] = []

    const $ = await fetchPage(url, 'tr.b-fight-details__table-row.js-fight-details-click')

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
        const $ = await fetchPage(fightUrl, 'a.b-link.b-fight-details__person-link')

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
        // Guard: if the page didn't fully load, these selectors come back empty and we'd
        // push a fight full of undefined values that Prisma then rejects. Skip it instead.
        if (fighterIds.length !== 2 || fightStatuses.length !== 2) {
            console.warn(`Skipping fight ${fightUrl}: incomplete scrape (fighters=${fighterIds.length}, statuses=${fightStatuses.length}) — page likely not fully loaded.`)
            continue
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
        // Time format examples: "3 Rnd (5-5-5)", "5 Rnd (5-5-5-5-5)", "1 Rnd (20)",
        // "1 Rnd + OT (15-3)", "1 Rnd + 2OT (15-3-3)", "No Time Limit".
        // The parenthesised list is each round's length in minutes, so its item count
        // is the scheduled round count. Preferred over the "N Rnd" prefix, which omits
        // the overtime rounds that pre-2000 cards use.
        const roundLengthsMatch = fightInfo.match(/Time format:[^(]*\(([\d\s-]+)\)/)
        const roundsScheduledMatch = fightInfo.match(/Time format:\s*(\d+)\s*Rnd/)
        const detailsMatch = fightInfo.match(/Details:\s*(.+)$/)

        // const methodOfVictory = $('i.b-fight-details__text-item_first').text().replace(/\s+/g, ' ').trim().replace('Details:', '').trim();

        // console.log(`methodOfVictory: ${methodOfVictory}`)
        const fightName = `${fighterName[0]} vs. ${fighterName[1]}`
        const fighter1Id = fighterIds[0]
        const fighter2Id = fighterIds[1]
        const fightLink = fightUrl
        const fightId = fightUrl.split('/fight-details/')[1].trim()
        const fighter1Result = fightStatuses[0]
        const fighter2Result = fightStatuses[1]
        const fightWeightClass = $('i.b-fight-details__fight-title').text().trim()
        const methodOfVictory = methodMatch ? methodMatch[1].trim() : null
        const roundsLasted = roundLastedMatch ? parseInt(roundLastedMatch[1], 10) : null
        const roundsScheduled = roundLengthsMatch
            ? roundLengthsMatch[1].split('-').length
            : roundsScheduledMatch ? parseInt(roundsScheduledMatch[1], 10) : null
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
        await new Promise(resolve => setTimeout(resolve, 1000));
    }
    
    return fightDetails
}
