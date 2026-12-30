# Машина: AlulaJsGoal

- machine: AlulaJsGoal
- revision: 1
- alula_version: 0.38
- language: ru

## Типы

```
Result перечисление NextBatch | GoalReached
```

## Данные

| имя | тип | начальное | не убывает |
|---|---|---|---|
| canon | строка | "" | — |
| gap | строка | "" | — |
| base | строка | "" | — |
| candidate | строка | "" | — |
| reported | строка | "" | — |
| passed | булево | ложь | — |
| complete | булево | ложь | — |
| evidence | строка | "" | — |

## Стороны

| имя | идентификатор | вид | настройка | разбор | профиль | сигналы | счётчик |
|---|---|---|---|---|---|---|---|
| host | host | свободный_ввод | — | — | — | plan { pin строка, scope строка, baseline строка }, build { sha строка, reviewed булево }, checks { sha строка, native булево, package_ok булево, browsers булево, ui булево, mutations булево, recovery булево, performance булево, report строка }, review { sha строка, approved булево, full_canon булево, benchmark булево }, merged { sha строка, clean булево }, closed | — |

## Состояния

- Начальное состояние: Audit

### Audit — обращение
- Сторона: host

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| сигнал(plan { pin: p, scope: s, baseline: b }) |  | canon = p<br>gap = s<br>base = b | Scope |

### Scope — развилка

| Условие | Действия | Куда |
|---|---|---|
| canon != "" && gap != "" && base != "" |  | Implement |
| иначе |  | Audit |

### Implement — обращение
- Сторона: host

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| сигнал(build { sha: h, reviewed: r }) |  | candidate = h<br>passed = r<br>complete = ложь<br>evidence = "" | Code |

### Code — развилка

| Условие | Действия | Куда |
|---|---|---|
| passed && candidate != "" && candidate != base |  | Verify |
| иначе |  | Implement |

### Verify — обращение
- Сторона: host

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| сигнал(checks { sha: h, native: n, package_ok: k, browsers: w, ui: u, mutations: m, recovery: d, performance: f, report: a }) |  | reported = h<br>passed = n && k && w && u && m && d && f<br>evidence = a | Tests |

### Tests — развилка

| Условие | Действия | Куда |
|---|---|---|
| reported != candidate |  | Verify |
| passed && evidence != "" |  | IndependentReview |
| иначе |  | Implement |

### IndependentReview — обращение
- Сторона: host

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| сигнал(review { sha: h, approved: a, full_canon: c, benchmark: b }) |  | reported = h<br>passed = a<br>complete = c && b | Acceptance |

### Acceptance — развилка

| Условие | Действия | Куда |
|---|---|---|
| reported != candidate |  | IndependentReview |
| passed |  | Merge |
| иначе |  | Implement |

### Merge — обращение
- Сторона: host

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| сигнал(merged { sha: h, clean: c }) |  | reported = h<br>passed = c | Release |

### Release — развилка

| Условие | Действия | Куда |
|---|---|---|
| reported == candidate && passed |  | Cleanup |
| иначе |  | Merge |

### Cleanup — обращение
- Сторона: host

| Событие | Условие | Действия | Куда |
|---|---|---|---|
| сигнал(closed) |  |  | Coverage |

### Coverage — развилка

| Условие | Действия | Куда |
|---|---|---|
| complete |  | Done |
| иначе |  | Continue |

### Done — конец

### Continue — конец

## Выход

- Результат: Result

| конец | когда | ответ |
|---|---|---|
| Done | истина | Ответ(Result.GoalReached) |
| Continue | истина | Ответ(Result.NextBatch) |
