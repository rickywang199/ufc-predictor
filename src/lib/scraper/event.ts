import { fetchPage } from "./utils";


// const url = "http://ufcstats.com/statistics/events/completed?page=all"

interface EventDetail{
    eventName: string
    eventUrl: string
    date: Date
    location: string
    fightDetails: FightDetail []
}
interface FightDetail {
    fightName: string
    fightUrl: string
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
        const fightCardDetails = await parseFightDetails(eventUrls[i])
        events.push({
            eventName: eventNames[i],
            eventUrl: eventUrls[i],
            date: slicedEventDates[i],
            location: slicedEventLocation[i],
            fightDetails: fightCardDetails,
        })
        console.log(JSON.stringify(events, null, 2))
    }
    return events
}



// Given a single event URL, scrapes all individual fight URLs from the fight card
// and visits each fight page to get the two fighter names.
// Returns an array of FightDetail with the matchup name ("Fighter1 vs. Fighter2") and fight URL.
export async function parseFightDetails(url: string): Promise<FightDetail []> {
    const fightUrls: string[] = []

    const $ = await fetchPage(url)

    // const fightRows = $('tr.b-fight-details__table-row.b-fight-details__table-row__hover.js-fight-details-click').toArray()

    $('tr.b-fight-details__table-row.b-fight-details__table-row__hover.js-fight-details-click').each((_,el) => {
        const dataLink = $(el).attr('data-link')
        if (dataLink){
            fightUrls.push(dataLink)
        }
        else{
            fightUrls.push('')
        }
    })
    const fightsInEvent: string[] = []


    for (const fightUrl of fightUrls){
        const $ = await fetchPage(fightUrl)

        const fighterName: string [] = []
        $('a.b-link.b-fight-details__person-link').each((_,el) => {
            fighterName.push($(el).text().trim())
        })
        fightsInEvent.push(`${fighterName[0]} vs. ${fighterName[1]}`)
    }

    const fightDetails: FightDetail [] = []

    for( let i = 0; i < fightUrls.length; i++){
        fightDetails.push({
            fightName: fightsInEvent[i],
            fightUrl: fightUrls[i]
        })
    }
    return fightDetails
}