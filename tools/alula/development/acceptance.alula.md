# Машина: Acceptance

- machine: Acceptance
- revision: 1
- alula_version: 0.38
- language: ru

## Вход

| имя | тип | примечание |
| --- | --- | --- |
| candidate | строка | — |
| reported | строка | — |
| approved | булево | — |
| evidence | строка | — |

## Данные

| имя | тип | начальное | не убывает |
|---|---|---|---|
| candidate | строка | вход.candidate | — |
| reported | строка | вход.reported | — |
| approved | булево | вход.approved | — |
| evidence | строка | вход.evidence | — |

## Состояния

- Начальное состояние: Check
- Конец ошибки: Errored

### Check — развилка

| Условие | Действия | Куда |
| --- | --- | --- |
| candidate != reported |  | Stale |
| candidate != "" && evidence != "" && approved |  | Ready |
| иначе |  | Retry |

### Stale — конец

### Ready — конец

### Retry — конец

### Errored — конец
- При входе: журнал(все_данные)

## Выход

- Результат: строка

| конец | когда | ответ |
|---|---|---|
| Stale | истина | Ответ("Stale") |
| Ready | истина | Ответ("Ready") |
| Retry | истина | Ответ("Retry") |
| Errored | истина | Отказ(КодСбоя.НетРезультата, "Acceptance") |
