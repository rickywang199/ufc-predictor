# Fighter Style Clustering Plan

## Goal

Give every fighter with enough data one **style**. KMeans finds 6 clusters, and
each cluster gets a name:

| Style            | Fighters  |
|------------------|----------:|
| Power striker    | 289       |
| Volume striker   | 394       |
| Clinch fighter   | 202       |
| Outside striker  | 378       |
| Grappler         | 244       |
| Control wrestler | 329       |
| **Total**        | **1,836** |

Fighters below the fight or strike minimum get `Unknown`.

## Scope

This version uses career averages (`avg_fighter_stats`), so it is for
**exploring, plotting and displaying** styles. Do not feed these labels into
the win/loss classifier: they include fights after the one being predicted.
See "Later" at the bottom.

## Steps

### 1. Load and join IDs (done in clusters.ipynb)

- [x] Map `fighterId` -> `ufcStatsId` using `fighters["id"]`
- [x] Count fights per fighter from `per_fight_stats`

### 2. Filter (done in clusters.ipynb)

- [x] Keep fighters with 3+ fights: 2,778 -> 1,899
- [x] Fix the print label: 879 is the number *removed*, not the number with 3+ fights
- [x] Fix the `'ufcStatsId' not in index` error. The cell overwrites
      `avg_fighter_stat_data`, so it fails when run twice. Leave that frame
      intact and put the features in a new one, `X`

### 3. Build features (raw units)bu

11 offence-only features, all from existing columns:

| Idea            | Feature                                             |
|-----------------|-----------------------------------------------------|
| Volume          | `avgSigStr`                                         |
| Accuracy        | `avgSigStrPct`                                      |
| Target          | `body_share`, `leg_share` (÷ `avgSigStr`)           |
| Position        | `clinch_share`, `ground_share` (÷ `avgSigStr`)      |
| Power           | `avgKd`                                             |
| Wrestling       | `avgTd`, `avgTdPct`, `avgControlTimeSec`            |
| Submissions     | `avgSubAtt`                                         |

- [x] Build `X` with the same index as the filtered frame
- [x] Replace `inf` with `NaN`
- [x] Check correlations. The highest pair is `avgTd` / `avgControlTimeSec`
      at 0.78, under the 0.85 cut-off, so keep both

Left out: head and distance shares (implied by the others), total strikes
(repeats volume), reversals (almost always 0), and defensive stats (they
depend on the opponent).

### 4. Impute, scale, cluster

- [x] Fit one pipeline: median imputer -> `StandardScaler` -> `KMeans`
- [x] Drop fighters with under 30 total significant strikes (`avgSigStr` x fights)
- [x] Use `n_clusters=6, n_init=200, random_state=42`
- [x] Cluster on the scaled features, not on the PCA output

After the 3-fight filter only `avgTdPct` still has NaNs (57 fighters).

### 5. Name the clusters

- [x] Review the median of each raw feature per cluster, plus typical fighters
- [x] Name each of the six clusters by its signature feature (median)

| Style            | Signature feature      |
|------------------|------------------------|
| Power striker    | highest `avgKd`        |
| Volume striker   | highest `avgSigStr`    |
| Clinch fighter   | highest `clinch_share` |
| Outside striker  | highest `leg_share`    |
| Grappler         | highest `avgSubAtt`    |
| Control wrestler | highest `avgTd`        |

"Grappler" mixes submission fighters with some ground strikers.
"Outside striker" has the highest typical leg share, but also the lowest accuracy
and few takedowns. Not all of them kick a lot, so use `leg_kick_level` for that.

KMeans numbers its clusters arbitrarily, and the numbers can change on every
refit. The notebook looks names up by signature feature and stops if two names
match one cluster. Review the profiles again after changing the data or settings.

### 6. Label the fighters

- [x] Map cluster number -> style with `CLUSTER_NAMES` from step 5
- [x] Assert that `style` has no NaNs

There are no "Boxer" or "Kickboxer" styles: the stats record where a strike
landed, not whether it was a punch or a kick.

- [x] Add `leg_kick_level` (High / Medium / Low) to the stand-up groups:
      Power, Volume and Outside striker. Everyone else is "Not rated"

`leg_kick_level` is a separate label, not a clustering input. Its limits:

- **The cut-offs are relative.** They are thirds of `leg_share` within the
  stand-up groups, so they move whenever the data or clusters change. "High"
  means high compared with other stand-up fighters.
- **Kicks to the head and body are not captured.** "Low" means few leg strikes.
  It does not mean the fighter mostly punches.

### 7. Plot

- [x] PCA to 2D on the scaled features, for display only
- [x] Give each style its own colour and marker shape
- [x] Print the PCA loadings so the axes can be explained

### 8. Check the result

- [x] Sizes are close to the table at the top
- [x] 10-15 fighters you know well land where you'd expect
- [x] Cross-tab style against each fighter's most common
      `fightWeightClass`. If they line up, the clusters are measuring size
- [x] Refit with a few other seeds and compare using `adjusted_rand_score`
- [x] Look at "Power striker" by hand. It is defined by knockdowns, so it mixes
      punchers and kickers. `leg_kick_level` only partly separates them

### 9. Save

- [x] Move the working code from the notebook into `clusters.py`
- [x] Save the pipeline and `CLUSTER_NAMES` **together** with joblib
- [x] Write `ufcStatsId, style, leg_kick_level` to `cache/fighter_styles.parquet`

## What the runs showed

- **Restarts matter:** at k=7 with the 30-strike minimum, `n_init=20` gave groups that
  depended on the seed (agreement as low as 0.46, 1.0 = identical).
  `n_init=200` brought it to 0.90-1.0.
- **The strike minimum matters too:** at k=7, minimums from 20 to 60 agree with each
  other at only 0.45-0.73, so treat the styles as rough labels.
- **Six clusters, not seven:** refitting on a random 95% of fighters, k=7 agreed
  with the full fit at a median of 0.67 (worst 0.49), against 0.91 (worst 0.81)
  for k=6, over 12 refits each.
- **Not cleanly separated:** the silhouette score is about 0.10 at k=6. Styles
  blend into each other, so expect borderline fighters.
- **Not just size, but partly era:** styles are only weakly linked to weight class
  (Cramer's V 0.14) and a little more to debut year (0.22). Volume strikers are 1%
  of fighters who debuted by 2005 and 31% since 2019. Per-fight averages may
  explain some of that.
- **`log1p` didn't help:** it lowered the silhouette and created a
  37-fighter cluster, so it is left out.

## Later

- Per-minute rates instead of per-fight averages (needs fight duration)
- Defensive features, one at a time
- `GaussianMixture` for blended labels ("70% wrestler, 30% boxer"), which
  would suit the borderline fighters
- **Classifier version:** rebuild the features from pre-fight rolling stats,
  and fit only on the training date range, as described in `model/PLAN.md`
