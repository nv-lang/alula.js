# Машина: Release

- machine: Release
- revision: 1
- alula_version: 0.38
- language: ru

## Вход

| имя | тип | примечание |
| --- | --- | --- |
| candidate | строка | — |
| reported | строка | — |
| clean | булево | — |

## Данные

| имя | тип | начальное | не убывает |
|---|---|---|---|
| candidate | строка | вход.candidate | — |
| reported | строка | вход.reported | — |
| clean | булево | вход.clean | — |

## Состояния

- Начальное состояние: Check
- Конец ошибки: Errored

### Check — развилка

| Условие | Действия | Куда |
| --- | --- | --- |
| candidate != "" && candidate == reported && clean |  | Ready |
| иначе |  | Retry |

### Ready — конец

### Retry — конец

### Errored — конец
- При входе: журнал(все_данные)

## Выход

- Результат: строка

| конец | когда | ответ |
|---|---|---|
| Ready | истина | Ответ("Ready") |
| Retry | истина | Ответ("Retry") |
| Errored | истина | Отказ(КодСбоя.НетРезультата, "Release") |
