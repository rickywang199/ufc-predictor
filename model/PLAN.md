# ML MODEL PLAN

## GOAL 
- for the model to predict whether a fighter will win or not
- provide confidence level


### Files
- data.py : pulls the necessary information from the database, helper functions
- features.py : formats the information for the classifier
- classifier.py : builds the necessary models for predictions
- run.py : runs the classifier
- test.py : test




# DATA.PY
- extract relevant tables:
    - Fighters
        - ufcStatsId                    <- join key
        - First Name, Last Name         <- display/debug only, NOT features
        - Fighter Arm Reach
        - Fighter Height
        - Fighter Stance
        - Fighter DOB                   <- nullable, leave NaN (trees handle it)
        - Total Elo, Striking Elo, Grappling Elo
            ^ SERVE-TIME ONLY. These are current ratings and include the
              outcome of the fight being predicted. Never in the training matrix.
              For training use the Pre Fight Elos on FightResults instead.

    - FightResults
        - ufcFightId, ufcStatsId1, ufcStatsId2   <- join keys
        - fightDate                              <- ordering backbone: rolling
                                                    stats, streaks, activity,
                                                    age, train/test split
        - Fighter1 Status, Fighter2 Status       <- label
        - Pre Fight Elos (all 6)
        - roundsScheduled                        <- 3 vs 5 shifts base rates
        - roundsLasted, fightDetails             <- parse duration -> per-min rates
        - fightWeightClass
        - methodOfVictory                        <- NOT a feature (outcome).
                                                    Used to drop NO_CONTEST and
                                                    to build finish-rate history.
        - eventLocation                          <- optional, altitude effect

    - PerFightStats
        - ufcStatsId, ufcFightId        <- join keys (fighter x fight junction)
        - PerStrikingStats
            - all stats
        - PerGrapplingStats
            - all stats

- DO NOT PULL:
    - AvgFighterStats / AvgStrikingStats / AvgGrapplingStats
        ^ career-to-date as of now, contains future fights. Rebuild pre-fight
          averages from PerFightStats instead.
    - Fighter.winRecord / lossRecord / drawRecord / noContestRecord
        ^ same leak. Rebuild by counting prior FightResults rows.


# FEATURES.PY
- derived, not pulled:
    - melt FightResults -> one row per fighter per fight, sort by
      (ufcStatsId, fightDate, ufcFightId)
    - pre-fight rolling stat averages: shift(1) then expanding/rolling mean
    - win streak / loss streak (cap ~4)
    - days since last fight, fights in trailing 365d
    - age at fight date (absolute for both + diff)
    - pre-fight record, opponent quality (mean pre-fight Elo faced)
    - style lean (strikingElo - grapplingElo), lean gap, style clash
    - all matchup features as fighter1 - fighter2 diffs

- every rolling feature needs shift(1) or the rolling exclusion.
  this is the easiest place to leak and it fails silently.

- drop rows: NO_CONTEST, CANCELED, TIED, either fighter's debut, null pre-Elo
- mirror-augment: duplicate each row with fighters swapped + label flipped
- split train/test by date, never randomly
