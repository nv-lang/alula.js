# Машина: Improvement

- machine: Improvement
- revision: 1
- alula_version: 0.38
- language: ru

## Вход

| имя | тип | примечание |
| --- | --- | --- |
| full_canon | булево | — |
| benchmark | булево | — |

## Данные

| имя | тип | начальное | не убывает |
|---|---|---|---|
| full_canon | булево | вход.full_canon | — |
| benchmark | булево | вход.benchmark | — |

## Состояния

- Начальное состояние: Check
- Конец ошибки: Errored

### Check — развилка

| Условие | Действия | Куда |
| --- | --- | --- |
| full_canon && benchmark |  | Reached |
| иначе |  | More |

### Reached — конец

### More — конец

### Errored — конец
- При входе: журнал(все_данные)

## Выход

- Результат: строка

| конец | когда | ответ |
|---|---|---|
| Reached | истина | Ответ("Reached") |
| More | истина | Ответ("More") |
| Errored | истина | Отказ(КодСбоя.НетРезультата, "Improvement") |
