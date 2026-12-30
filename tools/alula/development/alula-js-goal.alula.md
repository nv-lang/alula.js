# Машина: AlulaJsGoal

- machine: AlulaJsGoal
- revision: 2
- alula_version: 0.38
- language: ru

## Типы

```
Result перечисление NextBatch | GoalReached
```

## Данные

| имя | тип | начальное | не убывает |
|---|---|---|---|
| decision | строка | "" | — |
| canon | строка | "" | — |
| gap | строка | "" | — |
| base | строка | "" | — |
| candidate | строка | "" | — |
| reviewed | булево | ложь | — |
| reported | строка | "" | — |
| native | булево | ложь | — |
| package_ok | булево | ложь | — |
| browsers | булево | ложь | — |
| ui | булево | ложь | — |
| mutations | булево | ложь | — |
| recovery | булево | ложь | — |
| performance | булево | ложь | — |
| evidence | строка | "" | — |
| approved | булево | ложь | — |
| clean | булево | ложь | — |
| full_canon | булево | ложь | — |
| benchmark | булево | ложь | — |

## Стороны

| имя | идентификатор | вид | настройка | разбор | профиль | сигналы | счётчик |
|---|---|---|---|---|---|---|---|
| host | host | свободный_ввод | — | — | — | plan { pin строка, scope строка, baseline строка }, build { sha строка, reviewed булево }, checks { sha строка, native булево, package_ok булево, browsers булево, ui булево, mutations булево, recovery булево, performance булево, report строка }, review { sha строка, approved булево, full_canon булево, benchmark булево }, merged { sha строка, clean булево }, rollback { restored строка, clean булево }, closed | — |
| canonaudit | canonaudit | machine CanonAudit | — | — | — | — | canonaudit_attempt |
| planning | planning | machine Planning | — | — | — | — | planning_attempt |
| development | development | machine Development | — | — | — | — | development_attempt |
| verification | verification | machine Verification | — | — | — | — | verification_attempt |
| acceptance | acceptance | machine Acceptance | — | — | — | — | acceptance_attempt |
| release | release | machine Release | — | — | — | — | release_attempt |
| improvement | improvement | machine Improvement | — | — | — | — | improvement_attempt |

- Предел запросов: 1

## Состояния

- Начальное состояние: Audit

### Audit — обращение
- Сторона: host

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| сигнал(plan { pin: p, scope: s, baseline: b }) | | canon = p<br>gap = s<br>base = b | CallCanonAudit |

### Implement — обращение
- Сторона: host

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| сигнал(build { sha: h, reviewed: r }) | | candidate = h<br>reviewed = r<br>full_canon = ложь<br>benchmark = ложь<br>evidence = "" | CallDevelopment |

### Verify — обращение
- Сторона: host

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| сигнал(checks { sha: h, native: n, package_ok: k, browsers: w, ui: u, mutations: m, recovery: d, performance: f, report: a }) | | reported = h<br>native = n<br>package_ok = k<br>browsers = w<br>ui = u<br>mutations = m<br>recovery = d<br>performance = f<br>evidence = a | CallVerification |

### IndependentReview — обращение
- Сторона: host

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| сигнал(review { sha: h, approved: a, full_canon: c, benchmark: b }) | | reported = h<br>approved = a<br>full_canon = c<br>benchmark = b | CallAcceptance |

### Merge — обращение
- Сторона: host

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| сигнал(merged { sha: h, clean: c }) | | reported = h<br>clean = c | CallRelease |
| сигнал(rollback { restored: h, clean: c }) | h == base && c | candidate = ""<br>evidence = ""<br>full_canon = ложь<br>benchmark = ложь | Implement |

### Cleanup — обращение
- Сторона: host

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| сигнал(closed) | |  | CallImprovement |

### CallCanonAudit — обращение
- Сторона: canonaudit
- Запрос:

| поле запроса | выражение |
|---|---|
| canon | |
| gap | |

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| ответ(x) | | decision = x | RouteCanonAudit |
| сбой(reason) | | | Audit |

### RouteCanonAudit — развилка

| Условие | Действия | Куда |
| --- | --- | --- |
| decision == "Ready" |  | CallPlan |
| иначе |  | Audit |

### CallPlan — обращение
- Сторона: planning
- Запрос:

| поле запроса | выражение |
|---|---|
| base | |
| gap | |

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| ответ(x) | | decision = x | RoutePlanning |
| сбой(reason) | | | Audit |

### RoutePlanning — развилка

| Условие | Действия | Куда |
| --- | --- | --- |
| decision == "Ready" |  | Implement |
| иначе |  | Audit |

### CallDevelopment — обращение
- Сторона: development
- Запрос:

| поле запроса | выражение |
|---|---|
| base | |
| candidate | |
| reviewed | |

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| ответ(x) | | decision = x | RouteDevelopment |
| сбой(reason) | | | Implement |

### RouteDevelopment — развилка

| Условие | Действия | Куда |
| --- | --- | --- |
| decision == "Ready" |  | Verify |
| иначе |  | Implement |

### CallVerification — обращение
- Сторона: verification
- Запрос:

| поле запроса | выражение |
|---|---|
| candidate | |
| reported | |
| native | |
| package_ok | |
| browsers | |
| ui | |
| mutations | |
| recovery | |
| performance | |
| evidence | |

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| ответ(x) | | decision = x | RouteVerification |
| сбой(reason) | | | Verify |

### RouteVerification — развилка

| Условие | Действия | Куда |
| --- | --- | --- |
| decision == "Ready" |  | IndependentReview |
| decision == "Stale" |  | Verify |
| иначе |  | Implement |

### CallAcceptance — обращение
- Сторона: acceptance
- Запрос:

| поле запроса | выражение |
|---|---|
| candidate | |
| reported | |
| approved | |
| evidence | |

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| ответ(x) | | decision = x | RouteAcceptance |
| сбой(reason) | | | IndependentReview |

### RouteAcceptance — развилка

| Условие | Действия | Куда |
| --- | --- | --- |
| decision == "Ready" |  | Merge |
| decision == "Stale" |  | IndependentReview |
| иначе |  | Implement |

### CallRelease — обращение
- Сторона: release
- Запрос:

| поле запроса | выражение |
|---|---|
| candidate | |
| reported | |
| clean | |

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| ответ(x) | | decision = x | RouteRelease |
| сбой(reason) | | | Merge |

### RouteRelease — развилка

| Условие | Действия | Куда |
| --- | --- | --- |
| decision == "Ready" |  | Cleanup |
| иначе |  | Merge |

### CallImprovement — обращение
- Сторона: improvement
- Запрос:

| поле запроса | выражение |
|---|---|
| full_canon | |
| benchmark | |

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| ответ(x) | | decision = x | RouteImprovement |
| сбой(reason) | | | Cleanup |

### RouteImprovement — развилка

| Условие | Действия | Куда |
| --- | --- | --- |
| decision == "Reached" |  | Done |
| иначе |  | Continue |

### Done — конец

### Continue — конец

## Выход

- Результат: Result

| конец | когда | ответ |
|---|---|---|
| Done | истина | Ответ(Result.GoalReached) |
| Continue | истина | Ответ(Result.NextBatch) |
