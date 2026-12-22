# Fighter Style Clustering Plan

## Goal

Give every fighter with enough data a **primary class** and a **subclass**
(e.g. Wrestler / Ground-and-pounder).

One model, two levels: KMeans finds 7 subclasses, and a fixed mapping rolls
them up into 5 primary classes. There is no second model.

| Primary        | Subclasses                            | Fighters |
|----------------|---------------------------------------|---------:|
| Boxer          | Volume boxer, Power striker           | 748      |
| Kickboxer      | Kicker / outside striker              | 332      |
| Wrestler       | Control wrestler, Ground-and-pounder  | 415      |
| Grappler       | Submission grappler                   | 194      |
| Clinch fighter | Clinch fighter                        | 210      |
| **Total**      |                                       | **1,899** |

Fighters below the fight minimum get `Unknown` for both.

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

- [ ] Fit one pipeline: median imputer -> `StandardScaler` -> `KMeans`
- [ ] Use `n_clusters=7, n_init=20, random_state=42`
- [ ] Cluster on the scaled features, not on the PCA output

After the 3-fight filter only `avgTdPct` still has NaNs (57 fighters).

### 5. Name the clusters

- [ ] Print the median of each raw feature per cluster
- [ ] Name each cluster from its medians, using this as a guide:

| Subclass                 | What to look for                                 |
|--------------------------|--------------------------------------------------|
| Volume boxer             | highest `avgSigStr`                              |
| Power striker            | highest `avgKd`                                  |
| Kicker / outside striker | highest `leg_share`, low `ground_share`          |
| Control wrestler         | highest `avgTd` and `avgControlTimeSec`          |
| Ground-and-pounder       | highest `ground_share`                           |
| Submission grappler      | highest `avgSubAtt`                              |
| Clinch fighter           | highest `clinch_share`                           |

KMeans numbers its clusters arbitrarily, and the numbers can change on every
refit. Redo the number -> name mapping after each fit; never assume it carries over.

### 6. Roll up to primary classes

- [ ] Map cluster number -> subclass -> primary:

```python
SUBCLASS_TO_PRIMARY = {
    "Volume boxer": "Boxer",
    "Power striker": "Boxer",
    "Kicker / outside striker": "Kickboxer",
    "Control wrestler": "Wrestler",
    "Ground-and-pounder": "Wrestler",
    "Submission grappler": "Grappler",
    "Clinch fighter": "Clinch fighter",
}

# CLUSTER_NAMES = {0: "...", 1: "...", ...}  filled in by hand in step 5
result["subclass"] = result["cluster"].map(CLUSTER_NAMES)
result["primary"] = result["subclass"].map(SUBCLASS_TO_PRIMARY)
```

- [ ] Assert that neither column has NaNs, which catches typos in names

### 7. Plot

- [ ] PCA to 2D on the scaled features, for display only
- [ ] Colour by primary, use marker shape for subclass
- [ ] Print the PCA loadings so the axes can be explained

### 8. Check the result

- [ ] Sizes are close to the table at the top
- [ ] 10-15 fighters you know well land where you'd expect
- [ ] Cross-tab primary class against each fighter's most common
      `fightWeightClass`. If they line up, the clusters are measuring size
- [ ] Refit with a few other seeds and compare using `adjusted_rand_score`
- [ ] Look at "Power striker" by hand. It is defined by knockdowns, not by
      punching, so it may include kickers who don't belong under Boxer

### 9. Save

- [ ] Move the working code from the notebook into `clusters.py`
- [ ] Save the pipeline and `CLUSTER_NAMES` **together** with joblib
- [ ] Write `ufcStatsId, subclass, primary` to `cache/fighter_styles.parquet`

## What a trial run showed

Running steps 1-4 as written on the current cache gave 7 clusters that fit all
7 subclass names. The sizes are close to the table but not identical:

| Primary        | Table | Trial run |
|----------------|------:|----------:|
| Boxer          | 748   | 683       |
| Kickboxer      | 332   | 358       |
| Wrestler       | 415   | 466       |
| Grappler       | 194   | 196       |
| Clinch fighter | 210   | 196       |

The table probably came from slightly different features or settings. Update it
once the final run is chosen.

- **Fairly stable:** other seeds agreed at 0.86-0.94 (1.0 = identical).
- **Not cleanly separated:** the silhouette score is about 0.11 at k=7, and
  0.09-0.13 for every k from 3 to 9. Styles blend into each other, so k=7 is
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
