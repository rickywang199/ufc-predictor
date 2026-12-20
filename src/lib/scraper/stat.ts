import { fetchPage, absoluteUrl } from "./utils";

interface PerStrikingStats {                                                                                                                                  
      kd: number                                                                                                                                                  
      sigStr: number                                                                                                                                              
      sigStrPct: number | null                                                                                                                                           
      totalStr: number                                                                                                                                            
      headStr: number                                                                                                                                             
      bodyStr: number                                                                                                                                             
      legStr: number                                                                                                                                              
      distanceStr: number                                                                                                                                       
      clinchStr: number
      groundStr: number
      //defensive stats
      sigStrAbs: number
      sigStrAbsorbedPct: number | null               
      headAbs: number                     
      bodyAbs: number
      legAbs: number                                                                                                                                              
      kdReceived: number
    }                                                                                                                                                               
                                                                                                                                                                
interface PerGrapplingStats {
      td: number
      tdPct: number | null
      subAtt: number
      reversals: number
      controlTimeSec: number
      //defensive stats
      tdAbsorbed: number
      tdDefPct: number | null
      subAttReceived: number
      reversalsGiven: number
      timeControlled: number
    }

export interface FightStats{
    fighterName: string
    fighterId: string //ufcStatsId of the fighter
    fightId: string //ufcStatsId of the fight
    strikingStats: PerStrikingStats
    grapplingStats: PerGrapplingStats
}

/*
-----------------------------------------------------------------------------------------------
parses raw fight infos from events into FightStat classes

@param fightUrls - url of an event
@returns - an array of [FightStats, FightStats] the pair indicating two fighters that participated in a fight
-----------------------------------------------------------------------------------------------
*/
export async function parsePerFightStats(fightUrls: string): Promise<[FightStats,FightStats][]>{
//go into each fight url and scrape the fight stats for each fighter and return it as an array of FightStats

    // Helper functions to parse specific stat formats.
    // Counts default to 0 on any sentinel ("--", blank); percentages default to null.
    const parseLanded = (val: string) => {
        const n = parseInt(val.split(' of ')[0]);
        return isNaN(n) ? 0 : n;
    };
    const parseCount = (val: string) => {
        const n = parseInt(val);
        return isNaN(n) ? 0 : n;
    };
    const parsePct = (val: string): number | null => {
        const n = parseFloat(val.replace('%', ''));
        return isNaN(n) ? null : n / 100;
    };
    const parseTime = (val: string) => {
    if (!val || !val.includes(':')) return 0;   // "--" or blank → no control time
    const [minutes, seconds] = val.split(':').map(Number);
    if (isNaN(minutes) || isNaN(seconds)) return 0;
    return minutes * 60 + seconds;};

    const statUrl: string[] = []
    const statResult: [FightStats,FightStats][] = []
    const $ = await fetchPage(fightUrls)

    // Scrapes the fight stats page for each fight in the event and returns an array of FightStats for each fighter in each fight
    // Matches both the new (row-clickable/data-href) and old (js-fight-details-click/data-link) fight rows.
    $('tr.row-clickable, tr.js-fight-details-click').each((_,el) => {
        const link = $(el).attr('data-href') ?? $(el).attr('data-link')
        if (link){
            statUrl.push(absoluteUrl(link))
        }
    })

    // Loop through each fight URL, scrape the fight stats for each fighter, and return an array of FightStats
    for (const url of statUrl){
        const fightId = url.split('/fight-details/')[1].trim()
        console.log('='.repeat(100))
        console.log(`Processing per fight stats for fight [${fightId}]: ${url}`)
        const statTable: string[] = []
        const fightStats: string[] = []
        const $ = await fetchPage(url)

        const fighterIds: string[] = []
        //get fighter id
        $('a.b-link.b-fight-details__person-link').each((_,el) => {
            const href = $(el).attr('href')
            fighterIds.push(href ? href.split('/fighter-details/')[1].trim() : '')
        })

        // Ensure that we have exactly two fighter IDs for the fight
        if (fighterIds.length !== 2) {
            throw new Error(`Expected 2 fighter IDs, got ${fighterIds.length}`);
        }

        // Assign fighter IDs to variables for clarity
        const [fighter1Id, fighter2Id] = fighterIds;

        // Gets the stat table headers and pushes them into an array
        $('thead.b-fight-details__table-head th.b-fight-details__table-col').each((_,el) => {
            statTable.push($(el).text().trim())
        })
        //Gets the stat values for each fighter in the fight and pushes them into an array
        $('tbody.b-fight-details__table-body td.b-fight-details__table-col p.b-fight-details__table-text').each((_,el) => {
            fightStats.push($(el).text().trim())
        })

        // Old fights can have no stat table at all — skip rather than fabricate a row of zeros.
        if (statTable.length === 0) {
            console.warn(`Skipping fight ${fightId}: no stat table (unrecorded fight)`);
            continue;
        }

        // Ensure that the number of fight stats matches the expected count based on the stat table
        if (fightStats.length !== statTable.length * 2) {
            throw new Error(
                `Expected ${statTable.length * 2} stat values, got ${fightStats.length}`);
        }

        // returns an array of fight stats that is grouped in pairs by the each fight of the event
        const pairs: [string, string][] = [];
        for (let i = 0; i < fightStats.length; i += 2) {
            pairs.push([fightStats[i], fightStats[i + 1]]);
        }

        // creates a mapping of stat name to the pair of values for each fighter
        const statPair: Record<string, [string, string]> = {};
        statTable.forEach((header, j) => {
            statPair[header] = pairs[j];
            });   

        // creates a FightStats object for each fighter using the statPair mapping
        const oppTdPct1 = parsePct(statPair['Td %'][1])
        const fighter1Stats: FightStats = {
            fighterName: statPair['Fighter'][0],
            fighterId: fighter1Id,
            fightId: fightId,
            strikingStats: {
                kd: parseCount(statPair['KD'][0]),
                sigStr: parseLanded(statPair['Sig. str.'][0]),
                sigStrPct: parsePct(statPair['Sig. str. %'][0]),
                totalStr: parseLanded(statPair['Total str.'][0]),
                headStr: parseLanded(statPair['Head'][0]),
                bodyStr: parseLanded(statPair['Body'][0]),
                legStr: parseLanded(statPair['Leg'][0]),
                distanceStr: parseLanded(statPair['Distance'][0]),
                clinchStr: parseLanded(statPair['Clinch'][0]),
                groundStr: parseLanded(statPair['Ground'][0]),
                sigStrAbs: parseLanded(statPair['Sig. str.'][1]),
                sigStrAbsorbedPct: parsePct(statPair['Sig. str. %'][1]),
                headAbs: parseLanded(statPair['Head'][1]),
                bodyAbs: parseLanded(statPair['Body'][1]),
                legAbs: parseLanded(statPair['Leg'][1]),
                kdReceived: parseCount(statPair['KD'][1]),
            },
            grapplingStats: {
                td: parseLanded(statPair['Td'][0]),
                tdPct: parsePct(statPair['Td %'][0]),
                subAtt: parseCount(statPair['Sub. att'][0]),
                reversals: parseCount(statPair['Rev.'][0]),
                controlTimeSec: parseTime(statPair['Ctrl'][0]),
                tdAbsorbed: parseCount(statPair['Td'][1]),
                tdDefPct: oppTdPct1 === null? null : oppTdPct1 === 0? 0 : Math.round((1 - oppTdPct1) * 100) / 100,
                subAttReceived: parseCount(statPair['Sub. att'][1]),
                reversalsGiven: parseCount(statPair['Rev.'][1]),
                timeControlled: parseTime(statPair['Ctrl'][1]),
            },
        };
        // console.log(fighter1Stats)
        const oppTdPct2 = parsePct(statPair['Td %'][0])
        const fighter2Stats: FightStats = {
            fighterName: statPair['Fighter'][1],
            fighterId: fighter2Id,
            fightId: fightId,
            strikingStats: {
                kd: parseCount(statPair['KD'][1]),
                sigStr: parseLanded(statPair['Sig. str.'][1]),
                sigStrPct: parsePct(statPair['Sig. str. %'][1]),
                totalStr: parseLanded(statPair['Total str.'][1]),
                headStr: parseLanded(statPair['Head'][1]),
                bodyStr: parseLanded(statPair['Body'][1]),
                legStr: parseLanded(statPair['Leg'][1]),
                distanceStr: parseLanded(statPair['Distance'][1]),
                clinchStr: parseLanded(statPair['Clinch'][1]),
                groundStr: parseLanded(statPair['Ground'][1]),
                sigStrAbs: parseLanded(statPair['Sig. str.'][0]),
                sigStrAbsorbedPct: parsePct(statPair['Sig. str. %'][0]),
                headAbs: parseLanded(statPair['Head'][0]),
                bodyAbs: parseLanded(statPair['Body'][0]),
                legAbs: parseLanded(statPair['Leg'][0]),
                kdReceived: parseCount(statPair['KD'][0]),
            },
            grapplingStats: {
                td: parseLanded(statPair['Td'][1]),
                tdPct: parsePct(statPair['Td %'][1]),
                subAtt: parseCount(statPair['Sub. att'][1]),
                reversals: parseCount(statPair['Rev.'][1]),
                controlTimeSec: parseTime(statPair['Ctrl'][1]),
                tdAbsorbed: parseCount(statPair['Td'][0]),
                tdDefPct: oppTdPct2 === null? null : oppTdPct2 === 0? 0 : Math.round((1 - oppTdPct2) * 100) / 100,
                subAttReceived: parseCount(statPair['Sub. att'][0]),
                reversalsGiven: parseCount(statPair['Rev.'][0]),
                timeControlled: parseTime(statPair['Ctrl'][0]),
            },
        };
        console.log(`[${fightId}] ${fighter1Stats.fighterName} vs. ${fighter2Stats.fighterName}`)
        statResult.push([fighter1Stats, fighter2Stats]);
    }   
    return statResult
}
