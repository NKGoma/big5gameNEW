#!/usr/bin/env Rscript
# First Shift: measurement models per trait (docs/first-shift-big5-PRD.md, section 13).
#
#   python3 analysis/compute_metrics.py server/data/<study>/*.ndjson --module taxi -o metrics.csv --choices choices.csv
#   Rscript analysis/r/first_shift_cfa.R metrics.csv choices.csv out_dir
#
# Needs lavaan (install.packages("lavaan"); Debian and Ubuntu: r-cran-lavaan). For each trait: one
# factor on the indicators described in analysis/README.md, robust maximum likelihood (MLR) with full
# information for missing values (FIML), the factor's variance fixed to 1 and every indicator
# standardized beforehand; omega from the standardized solution; per facet the split-half
# reliability of the choices (odd against even, Spearman-Brown); two sensitivity models
# (without traffic rules, without small talk). Driving on busy fares has its own exploratory model:
# the change from calm to busy fares on the Neuroticism factor, with driving skill held constant.
#
# The indicators, their orientation and the models are candidates (TO VERIFY). With few participants
# (or the dry run's robots) a model does not converge: the output then says so instead of stopping.
# Flagged rows are used as they are: choose exclusions before running this.
#
# Delegation (the robin_ columns) is a construct of its own and never enters a model of a trait
# (docs/first-shift-v3-robin-PRD.md, section 1). The script does not see those columns.

args <- commandArgs(trailingOnly = TRUE)
if (length(args) != 3) stop("usage: Rscript first_shift_cfa.R metrics.csv choices.csv out_dir", call. = FALSE)
suppressPackageStartupMessages(library(lavaan))

metrics <- read.csv(args[1], stringsAsFactors = FALSE)
metrics <- metrics[!grepl("^robin_", names(metrics))]
choices <- read.csv(args[2], stringsAsFactors = FALSE)
out <- args[3]
dir.create(out, showWarnings = FALSE, recursive = TRUE)

# ---- Indicators, all pointing at more of the trait ------------------------------------------------

row_mean <- function(...) {
  m <- cbind(...)
  r <- rowMeans(m, na.rm = TRUE)
  r[!is.finite(r)] <- NA
  r
}
z <- function(x) {
  x <- as.numeric(x)
  s <- sd(x, na.rm = TRUE)
  if (is.na(s) || s == 0) return(rep(NA_real_, length(x)))
  (x - mean(x, na.rm = TRUE)) / s
}

d <- with(metrics, data.frame(
  # Openness: three parcels, one per facet. Music = choices and radio time in equal parts
  o_music = row_mean(artistic_mean, radio_complex_share),
  o_adventure = adventurousness_mean,
  o_ideas = intellect_mean,
  # Conscientiousness
  c_logbook = self_discipline_mean,
  c_litter = orderliness_mean,
  c_items = dutifulness_mean,
  c_fuel = deliberation_mean,
  c_rules = traffic_rules_mean,
  # Extraversion
  e_rides = shared_ride_mean,
  e_seat = diner_seat_mean,
  e_channel_time = channel_share,
  e_channel_replies = channel_replies_mean,
  e_talk = small_talk_mean,
  e_harbor = harbor_mean,
  # Agreeableness
  a_svo = svo_angle,
  a_stranded = stranded_mean,
  a_short = short_of_money_mean,
  a_voucher = voucher_mean,
  a_cutoff = cut_off_mean,
  # Neuroticism
  n_checking = map_checking,
  n_presses = log1p(setback_presses_per_s),
  n_recovery = log1p(setback_recovery_ms / 1000),
  # exploratory: each player's busy fares minus their own calm fares
  n_driving = row_mean(z(busy_calm_wall_bounces_per_min), z(busy_calm_hard_brakes_per_min), z(busy_calm_reversals_per_10s)),
  # controls for skill: the same metrics on the tutorial fare, and gaming hours if they were joined to metrics.csv
  first_fare = row_mean(z(first_wall_bounces_per_min), z(first_hard_brakes_per_min), z(first_reversals_per_10s)),
  gaming_hours = if ("gaming_hours" %in% names(metrics)) as.numeric(gaming_hours) else NA_real_
))
d[] <- lapply(d, z)

models <- list(
  O = list(indicators = c("o_music", "o_adventure", "o_ideas")), # three indicators: saturated, its fit says nothing
  C = list(indicators = c("c_logbook", "c_litter", "c_items", "c_fuel", "c_rules")),
  E = list(
    indicators = c("e_rides", "e_seat", "e_channel_time", "e_channel_replies", "e_talk", "e_harbor"),
    residual = c("e_channel_time", "e_channel_replies")
  ),
  A = list(indicators = c("a_svo", "a_stranded", "a_short", "a_voucher", "a_cutoff")),
  N = list(indicators = c("n_checking", "n_presses", "n_recovery")) # saturated, like O
)
without <- function(m, x) modifyList(m, list(indicators = setdiff(m$indicators, x)))
models$C_without_rules <- without(models$C, "c_rules")
models$E_without_small_talk <- without(models$E, "e_talk")

# ---- One factor per trait -------------------------------------------------------------------------

clean <- function(x) substr(trimws(gsub("[[:space:]]+", " ", x)), 1, 140)
# Few cases or no variance: lavaan warns or stops; both end up in the status
estimate <- function(syntax, ...) {
  notes <- character()
  fit <- withCallingHandlers(
    tryCatch(sem(syntax, data = d, estimator = "MLR", missing = "fiml", std.lv = TRUE, ...), error = function(e) conditionMessage(e)),
    warning = function(w) {
      notes <<- c(notes, conditionMessage(w))
      invokeRestart("muffleWarning")
    }
  )
  if (is.character(fit)) return(list(fit = NULL, status = clean(fit)))
  if (!lavInspect(fit, "converged")) return(list(fit = NULL, status = "did not converge"))
  # a solution that is not one: a negative variance, or no standard errors
  proper <- suppressWarnings(lavInspect(fit, "post.check"))
  list(fit = fit, status = if (!proper) "improper solution" else if (length(notes)) clean(notes[1]) else "ok")
}

fit_one <- function(name, m) {
  has <- m$indicators[colSums(!is.na(d[m$indicators])) > 0]
  gone <- setdiff(m$indicators, has)
  about <- data.frame(model = name, n = sum(rowSums(!is.na(d[has])) > 0), indicators = length(has), dropped = paste(gone, collapse = ";"))
  fail <- function(why) {
    list(fit = cbind(about, status = why, chisq = NA, df = NA, pvalue = NA, cfi = NA, tli = NA, rmsea = NA, srmr = NA, omega = NA), loadings = NULL)
  }
  if (length(has) < 3) return(fail("fewer than three indicators vary"))
  syntax <- paste("f =~", paste(has, collapse = " + "))
  if (!is.null(m$residual) && all(m$residual %in% has)) syntax <- paste0(syntax, "\n", paste(m$residual, collapse = " ~~ "))
  e <- estimate(syntax)
  if (is.null(e$fit)) return(fail(e$status))
  std <- standardizedSolution(e$fit)
  l <- std[std$op == "=~", ]
  theta <- lavInspect(e$fit, "std")$theta
  fm <- tryCatch(
    fitMeasures(e$fit, c("chisq.scaled", "df.scaled", "pvalue.scaled", "cfi.robust", "tli.robust", "rmsea.robust", "srmr")),
    error = function(e) rep(NA_real_, 7)
  )
  fm <- as.numeric(fm)
  if (is.na(fm[2]) || fm[2] == 0) fm[c(1, 3:7)] <- NA # saturated
  # omega for the sum of the standardized indicators, with any residual covariance in the total variance
  omega <- if (e$status == "ok") sum(l$est.std)^2 / (sum(l$est.std)^2 + sum(theta)) else NA
  list(
    fit = cbind(about, status = e$status, chisq = fm[1], df = fm[2], pvalue = fm[3], cfi = fm[4], tli = fm[5], rmsea = fm[6], srmr = fm[7], omega = omega),
    loadings = data.frame(model = name, indicator = l$rhs, loading = l$est.std, se = l$se, ci_low = l$ci.lower, ci_high = l$ci.upper)
  )
}
fits <- Map(fit_one, names(models), models)
fit_table <- do.call(rbind, lapply(fits, `[[`, "fit"))
loadings <- do.call(rbind, lapply(fits, `[[`, "loadings"))
if (is.null(loadings)) loadings <- data.frame(model = character(), indicator = character(), loading = numeric(), se = numeric(), ci_low = numeric(), ci_high = numeric())

# ---- Exploratory: driving on busy against calm fares -----------------------------------------------
# Not evidence for the scale (GUARDRAILS.md): does the change in driving go with the Neuroticism factor,
# given the driving on the tutorial fare and, when known, gaming hours? Standardized coefficients.

explore_driving <- function() {
  varies <- function(x) x[colSums(!is.na(d[x])) > 0]
  has <- varies(models$N$indicators)
  controls <- varies(c("first_fare", "gaming_hours"))
  row <- function(status, predictor = NA, b = NA, se = NA, low = NA, high = NA) {
    data.frame(
      outcome = "n_driving", predictor = predictor, estimate = b, se = se, ci_low = low, ci_high = high,
      n = sum(!is.na(d$n_driving)), controls = paste(controls, collapse = ";"), status = status
    )
  }
  if (length(has) < 3) return(row("fewer than three indicators vary"))
  if (all(is.na(d$n_driving))) return(row("driving does not vary"))
  syntax <- c(paste("f =~", paste(has, collapse = " + ")), paste("n_driving ~", paste(c("f", controls), collapse = " + ")))
  syntax <- c(syntax, if (length(controls)) paste("f ~~", paste(controls, collapse = " + ")), if (length(controls) == 2) paste(controls, collapse = " ~~ "))
  e <- estimate(paste(syntax, collapse = "\n"), fixed.x = FALSE)
  if (is.null(e$fit)) return(row(e$status))
  std <- standardizedSolution(e$fit)
  b <- std[std$op == "~", ]
  row(e$status, ifelse(b$rhs == "f", "N", b$rhs), b$est.std, b$se, b$ci.lower, b$ci.upper)
}
driving <- explore_driving()

# ---- Split halves per facet -----------------------------------------------------------------------
# Every participant's coded choices of a facet in the order they came, odd against even. Occasions are
# numbered over all participants (every shift is the same), so a missing choice moves no other one.

split_half <- function(facet) {
  x <- choices[choices$facet == facet & !is.na(choices$code), ]
  x$slot <- paste(x$probe, x$occasion)
  # several lights or zones on one fare: numbered within the fare
  x$slot <- paste(x$slot, ave(x$code, x$participant_id, x$slot, FUN = seq_along))
  order_of <- sort(tapply(x$choice_index, x$slot, median))
  x$half <- match(x$slot, names(order_of)) %% 2
  odd <- tapply(x$code[x$half == 1], x$participant_id[x$half == 1], mean)
  even <- tapply(x$code[x$half == 0], x$participant_id[x$half == 0], mean)
  both <- intersect(names(odd), names(even))
  r <- if (length(both) >= 3) suppressWarnings(cor(odd[both], even[both])) else NA
  data.frame(
    trait = x$trait[1], facet = facet, n = length(both), choices = length(order_of),
    r_halves = r, spearman_brown = if (is.na(r) || r <= -1) NA else 2 * r / (1 + r)
  )
}
facets <- unique(choices$facet[!is.na(choices$code) & choices$facet != "unscored"])
slots <- sapply(facets, function(f) length(unique(paste(choices$probe, choices$occasion)[choices$facet == f & !is.na(choices$code)])))
halves <- do.call(rbind, lapply(facets[slots >= 2], split_half))

# ---- Output ---------------------------------------------------------------------------------------

rounded <- function(t) {
  num <- vapply(t, is.numeric, logical(1))
  t[num] <- lapply(t[num], round, digits = 3)
  t
}
save_as <- function(t, name) write.csv(rounded(t), file.path(out, paste0("first_shift_", name, ".csv")), row.names = FALSE, na = "")
save_as(fit_table, "cfa_fit")
save_as(loadings, "cfa_loadings")
save_as(halves, "split_half")
save_as(driving, "exploratory_driving")

options(width = 160)
cat("First Shift,", nrow(metrics), "participants\n\nOne factor per trait (MLR, FIML). O and N are saturated: read the loadings and omega only.\n")
print(rounded(fit_table), row.names = FALSE)
cat("\nStandardized loadings\n")
print(rounded(loadings), row.names = FALSE)
cat("\nSplit halves per facet (odd against even, Spearman-Brown)\n")
print(rounded(halves), row.names = FALSE)
