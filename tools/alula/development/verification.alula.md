# Машина: Verification

- machine: Verification
- revision: 1
- alula_version: 0.38
- language: ru

## Вход

| имя | тип | примечание |
| --- | --- | --- |
| candidate | строка | — |
| reported | строка | — |
| native | булево | — |
| package_ok | булево | — |
| browsers | булево | — |
| ui | булево | — |
| mutations | булево | — |
| recovery | булево | — |
| performance | булево | — |
| evidence | строка | — |

## Данные

| имя | тип | начальное | не убывает |
|---|---|---|---|
| candidate | строка | вход.candidate | — |
| reported | строка | вход.reported | — |
| native | булево | вход.native | — |
| package_ok | булево | вход.package_ok | — |
| browsers | булево | вход.browsers | — |
| ui | булево | вход.ui | — |
| mutations | булево | вход.mutations | — |
| recovery | булево | вход.recovery | — |
| performance | булево | вход.performance | — |
| evidence | строка | вход.evidence | — |

## Состояния

- Начальное состояние: Check
- Конец ошибки: Errored

### Check — развилка

| Условие | Действия | Куда |
| --- | --- | --- |
| candidate != reported |  | Stale |
| candidate != "" && native && package_ok && browsers && ui && mutations && recovery && performance && evidence != "" |  | Ready |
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
| Errored | истина | Отказ(КодСбоя.НетРезультата, "Verification") |
