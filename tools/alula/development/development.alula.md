# Машина: Development

- machine: Development
- revision: 1
- alula_version: 0.38
- language: ru

## Вход

| имя | тип | примечание |
| --- | --- | --- |
| base | строка | — |
| candidate | строка | — |
| reviewed | булево | — |

## Данные

| имя | тип | начальное | не убывает |
|---|---|---|---|
| base | строка | вход.base | — |
| candidate | строка | вход.candidate | — |
| reviewed | булево | вход.reviewed | — |

## Состояния

- Начальное состояние: Check
- Конец ошибки: Errored

### Check — развилка

| Условие | Действия | Куда |
| --- | --- | --- |
| reviewed && candidate != "" && candidate != base |  | Ready |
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
| Errored | истина | Отказ(КодСбоя.НетРезультата, "Development") |
