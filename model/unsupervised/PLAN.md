# Fighter Style Clustering Plan

## Goal

Give every fighter with enough data one **style**. KMeans finds 7 clusters, and
each cluster gets a name:

| Style                 | Fighters  |
|-----------------------|----------:|
| Low-wrestling striker | 342       |
| Volume striker        | 416       |
| Power striker         | 257       |
| Ground striker        | 166       |
| Clinch fighter        | 199       |
| Control wrestler      | 253       |
| Submission grappler   | 203       |
| **Total**             | **1,836** |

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
- [ ] Fix the print label: 879 is the number *removed*, not the number with 3+ fights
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
- [x] Use `n_clusters=7, n_init=200, random_state=42`
- [x] Cluster on the scaled features, not on the PCA output

After the 3-fight filter only `avgTdPct` still has NaNs (57 fighters).

### 5. Name the clusters

- [x] Review the median of each raw feature per cluster, plus typical fighters
- [x] Name each cluster from its profile:

| Style                 | Signature feature (median) | Fighters |
|-----------------------|--------------------------|---------:|
| Low-wrestling striker | lowest `avgTd`           | 342      |
| Volume striker        | highest `avgSigStr`      | 416      |
| Clinch fighter        | highest `clinch_share`   | 199      |
| Power striker         | highest `avgKd`          | 257      |
| Ground striker        | highest `ground_share`   | 166      |
| Control wrestler      | highest `avgTd`          | 253      |
| Submission grappler   | highest `avgSubAtt`      | 203      |
| **Total**             |                          | **1,836** |

KMeans numbers its clusters arbitrarily, and the numbers can change on every
refit. The notebook looks names up by signature feature and stops if two names
match one cluster. Review the profiles again after changing the data or settings.

### 6. Label the fighters

- [x] Map cluster number -> style with `CLUSTER_NAMES` from step 5
- [x] Assert that `style` has no NaNs

There are no "Boxer" or "Kickboxer" styles: the stats record where a strike
landed, not whether it was a punch or a kick.

- [x] Add `leg_kick_level` (High / Medium / Low) to the stand-up groups:
      Low-wrestling, Volume and Power striker. Everyone else is "Not rated"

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

- [ ] Sizes are close to the table at the top
- [ ] 10-15 fighters you know well land where you'd expect
- [ ] Cross-tab style against each fighter's most common
      `fightWeightClass`. If they line up, the clusters are measuring size
- [ ] Refit with a few other seeds and compare using `adjusted_rand_score`
- [ ] Look at "Power striker" by hand. It is defined by knockdowns, so it mixes
      punchers and kickers. `leg_kick_level` only partly separates them

### 9. Save

- [ ] Move the working code from the notebook into `clusters.py`
- [ ] Save the pipeline and `CLUSTER_NAMES` **together** with joblib
- [ ] Write `ufcStatsId, style, leg_kick_level` to `cache/fighter_styles.parquet`

## What the runs showed

- **Restarts matter:** with the 30-strike minimum, `n_init=20` gave groups that
  depended on the seed (agreement as low as 0.46, 1.0 = identical).
  `n_init=200` brought it to 0.90-1.0.
- **The strike minimum matters too:** minimums from 20 to 60 agree with each
  other at only 0.45-0.73, so treat the styles as rough labels.
- **Not cleanly separated:** the silhouette score is about 0.10 at k=7. An
  earlier run without the strike minimum gave 0.09-0.13 for every k from 3 to 9. Styles blend into each other, so k=7 is
  chosen because the groups can be named, not because the score demands it.
  Expect borderline fighters.
- **`log1p` didn't help:** it lowered the silhouette and created a
  37-fighter cluster, so it is left out.

## Later

- Per-minute rates instead of per-fight averages (needs fight duration)
- Defensive features, one at a time
- `GaussianMixture` for blended labels ("70% wrestler, 30% boxer"), which
  would suit the borderline fighters
- **Classifier version:** rebuild the features from pre-fight rolling stats,
  and fit only on the training date range, as described in `model/PLAN.md`
