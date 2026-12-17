# ML MODEL PLAN

## GOAL 
- for the model to predict whether a fighter will win or not
- provide confidence level


### Files
- data.py : pulls the necessary information from the database, helper functions
- features.py : formats the information for the classifier
- clusters.py : unsupervised model that groups fighters into style classes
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
    - style class from clusters.py (see below), plus class-vs-class matchup
    - all matchup features as fighter1 - fighter2 diffs

- every rolling feature needs shift(1) or the rolling exclusion.
  this is the easiest place to leak and it fails silently.

- drop rows: NO_CONTEST, CANCELED, TIED, either fighter's debut, null pre-Elo
- mirror-augment: duplicate each row with fighters swapped + label flipped
- split train/test by date, never randomly


# CLUSTERS.PY
- goal: unsupervised grouping of fighters into style classes
  (e.g. pressure striker, counter striker, wrestler, submission grappler,
  brawler) to use as classifier features. No labels: the win/loss result
  is never an input to the clustering.

- input: a "style vector" per fighter per fight, built in features.py from
  the PRE-FIGHT rolling stats (same shift(1) rule). Rates, not totals, so
  fight length doesn't dominate:
    - sig strikes landed / min, sig strike accuracy, sig strikes absorbed / min
    - strike location share: head / body / leg
    - strike position share: distance / clinch / ground
    - takedowns / 15 min, takedown accuracy, takedown defence
    - sub attempts / 15 min, control time %, reversals
    - knockdowns / 15 min
  ^ needs fight duration from roundsLasted + fightDetails

- preprocessing:
    - min fights before a fighter gets a class (~3). fewer -> "unknown"
      class, since 1-2 fights is noise, not a style
    - standardise every column (StandardScaler); optionally standardise
      within weight class so heavyweights don't all land in one group
    - optional PCA before clustering if columns are highly correlated

- model:
    - start with KMeans (simple, easy to read centroids)
    - try GaussianMixture: soft probabilities ("70% wrestler, 30% striker")
      make better classifier features than one hard label
    - choose k with silhouette score (KMeans) / BIC (GMM), expect ~4-8
    - inspect centroids, name each class by hand. If a class can't be
      named, k is probably wrong

- leakage (same rules as features.py):
    - fit scaler + clusterer on the TRAINING date range only, then
      .predict() on the test range. Never fit on all fights
    - assign the class from the pre-fight style vector, so a fighter's
      class can change over a career and never uses the fight being predicted
    - do NOT cluster on AvgFighterStats (career-to-date, contains the future)

- outputs to features.py:
    - fighter1 class, fighter2 class (one-hot) or GMM probabilities
    - matchup: class A vs class B pair, and the historical win rate of
      class A vs class B computed from earlier fights only
    - save fitted scaler + model with joblib so run.py assigns classes
      the same way at serve time (serve time uses current stats)

- sanity checks:
    - well-known fighters land in the class you'd expect
    - class sizes aren't wildly skewed (one giant blob = bad features/k)
    - classifier with vs without class features on the test split:
      keep them only if they actually help
