// Both diagnostics and the strict acceptance probe must use the same seven inputs.
const ref = 'test/native-session/fixtures/038/'
export const corpus = [
  {name:'task',src:'test/kanban038/task.alula.md',ref:'test/kanban038/task.alula.json'},
  {name:'mixed',src:'test/kanban038/mixed.alula.md',ref:'test/kanban038/mixed.alula.json'},
  {name:'mirror',src:'test/kanban038/mirror.alula.md',ref:'test/kanban038/mirror.json'},
  {name:'move',src:'fixtures/move/move.alula.md',ref:ref+'move.json'},
  {name:'note',src:'test/native-session/fixtures/note/note.alula.md',ref:ref+'note.json'},
  {name:'choose',src:'test/admission/fixtures-038/choose.alula.md',ref:'test/admission/fixtures-038/choose.json'},
  {name:'flags',src:'test/admission/fixtures-038/flags.alula.md',ref:'test/admission/fixtures-038/flags.json'}
]
