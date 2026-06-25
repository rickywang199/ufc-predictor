import { fetchPage } from "./utils";
import { parseEventDetails ,parseFightDetails } from "./event";
import { fightStatus } from "@prisma/client";
import { stat } from "fs";


// Striking (PerStrikingStats)                                                                                                                                     
//   - kd — knockdowns                                                                                                                                               
//   - sigStr — significant strikes landed                                                                                                                           
//   - sigStrPct — significant strike accuracy %                                                                                                                     
//   - totalStr — total strikes landed                                                                                                                               
//   - headStr — head strikes landed                                                                                                                                 
//   - bodyStr — body strikes landed                                                                                                                                 
//   - legStr — leg strikes landed                                                                                                                                   
//   - distanceStr — distance strikes landed                                                                                                                         
//   - clinchStr — clinch strikes landed    
//   - groundStr — ground strikes landed                                                                                                                             
//   - sigStrAbs — significant strikes absorbed                                                                                                                    
//   - sigStrAbsorbedPct — sig strikes absorbed %                                                                                                                    
//   - headAbs — head strikes absorbed                                                                                                                               
//   - bodyAbs — body strikes absorbed       
//   - legAbs — leg strikes absorbed                                                                                                                                 
//   - kdReceived — knockdowns received                                                                                                                              
   
//   Grappling (PerGrapplingStats)                                                                                                                                   
//   - td — takedowns landed                                                                                                                                       
//   - tdPct — takedown accuracy %                                                                                                                                   
//   - subAtt — submission attempts                                                                                                                                  
//   - reversals — reversals                     
//   - controlTimeSec — control time in seconds                                                                                                                      
//   - tdAbsorbed — takedowns absorbed                                                                                                                             
//   - tdDefPct — takedown defense %                                                                                                                                 
//   - subAttReceived — submission attempts received
//   - reversalsGiven — reversals given                                                                                                                              
//   - timeControlled — time controlled (seconds)    

interface PerStrikingStats {                                                                                                                                  
      kd: number                                                                                                                                                  
      sigStr: number                                                                                                                                              
      sigStrPct: number                                                                                                                                           
      totalStr: number                                                                                                                                            
      headStr: number                                                                                                                                             
      bodyStr: number                                                                                                                                             
      legStr: number                                                                                                                                              
      distanceStr: number                                                                                                                                       
      clinchStr: number
      groundStr: number
      //defensive stats
      sigStrAbs: number
      sigStrAbsorbedPct: number               
      headAbs: number                     
      bodyAbs: number
      legAbs: number                                                                                                                                              
      kdReceived: number
    }                                                                                                                                                               
                                                                                                                                                                
interface PerGrapplingStats {
      td: number
      tdPct: number
      subAtt: number                          
      reversals: number                   
      controlTimeSec: number
      //defensive stats
      tdAbsorbed: number                                                                                                                                          
      tdDefPct: number
      subAttReceived: number                                                                                                                                      
      reversalsGiven: number                                                                                                                                    
      timeControlled: number
    }

interface FightStats{
    fighterName: string
    strikingStats: PerStrikingStats
    grapplingStats: PerGrapplingStats
}


export async function parseFigherStats(fightUrls: string): Promise<[FightStats,FightStats][]>{
//go into each fight url and scrape the fight stats for each fighter and return it as an array of FightStats

    // Helper functions to parse specific stat formats
    const parseLanded = (val: string) => parseInt(val.split(' of ')[0]);
    const parsePct = (val: string) => {const temp = parseFloat(val.replace('%', '')); return temp/100;};
    const parseTime = (val: string) => {
        const [minutes, seconds] = val.split(':').map(Number);
        return minutes * 60 + seconds;        
    }

    const statUrl: string[] = []
    const statResult: [FightStats,FightStats][] = []
    const $ = await fetchPage(fightUrls)

    // Scrapes the fight stats page for each fight in the event and returns an array of FightStats for each fighter in each fight
    $('tr.b-fight-details__table-row.b-fight-details__table-row__hover.js-fight-details-click').each((_,el) => {
        const dataLink = $(el).attr('data-link')
        if (dataLink){
            statUrl.push(dataLink)
        }
        else{
            let statUrl = ''
        }
    })

    // Loop through each fight URL, scrape the fight stats for each fighter, and return an array of FightStats
    for (const url of statUrl){
        const statTable: string[] = []
        const fightStats: string[] = []
        const $ = await fetchPage(url)

        // Gets the stat table headers and pushes them into an array
        $('thead.b-fight-details__table-head th.b-fight-details__table-col').each((_,el) => {
            statTable.push($(el).text().trim())
        })
        //Gets the stat values for each fighter in the fight and pushes them into an array
        $('tbody.b-fight-details__table-body td.b-fight-details__table-col p.b-fight-details__table-text').each((_,el) => {
            fightStats.push($(el).text().trim())
        })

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
        const fighter1Stats: FightStats = {
            fighterName: statPair['Fighter'][0],
            strikingStats: {
                kd: parseInt(statPair['KD'][0]),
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
                kdReceived: parseInt(statPair['KD'][1]),
            },
            grapplingStats: {
                td: parseInt(statPair['Td'][0]),
                tdPct: parsePct(statPair['Td %'][0]),
                subAtt: parseInt(statPair['Sub. att'][0]),
                reversals: parseInt(statPair['Rev.'][0]),
                controlTimeSec: parseTime(statPair['Ctrl'][0]),
                tdAbsorbed: parseInt(statPair['Td'][1]),
                tdDefPct: parsePct(statPair['Td %'][1]),
                subAttReceived: parseInt(statPair['Sub. att'][1]),
                reversalsGiven: parseInt(statPair['Rev.'][1]),
                timeControlled: parseTime(statPair['Ctrl'][1]),
            },
        };
        console.log(fighter1Stats)
        const fighter2Stats: FightStats = {
            fighterName: statPair['Fighter'][1],
            strikingStats: {
                kd: parseInt(statPair['KD'][1]),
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
                kdReceived: parseInt(statPair['KD'][0]),
            },
            grapplingStats: {
                td: parseInt(statPair['Td'][1]),
                tdPct: parsePct(statPair['Td %'][1]),
                subAtt: parseInt(statPair['Sub. att'][1]),
                reversals: parseInt(statPair['Rev.'][1]),
                controlTimeSec: parseTime(statPair['Ctrl'][1]),
                tdAbsorbed: parseInt(statPair['Td'][0]),
                tdDefPct: parsePct(statPair['Td %'][0]),
                subAttReceived: parseInt(statPair['Sub. att'][0]),
                reversalsGiven: parseInt(statPair['Rev.'][0]),
                timeControlled: parseTime(statPair['Ctrl'][0]),
            },
        };
        console.log(fighter2Stats)
        statResult.push([fighter1Stats, fighter2Stats]);
    }   
    return statResult
}

//i need to get eventdetails from import { parseEventDetails, parseFightDetails } from "./event";
//loop through each object in the array and then loop through each fight within those objects and extract the fight details there

//step 1, make a function taht would take in the singluar fight url from the event and extract the fight stats
//in the fight url find the url that redirects to the fight stats then parse the stats and return it
// parseFightDetails() → gives you fightUrl[]
//      ↓                                                                                                                                                          
// parseFightStats(fightUrl) → scrapes that page, returns stats split by fighter1 and fighter2    

