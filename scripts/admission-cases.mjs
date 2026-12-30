import {readFileSync} from 'node:fs'

const read = file => JSON.parse(readFileSync(new URL('../test/admission/fixtures-038/'+file,import.meta.url)))
export const admissionTree = read('choose.json')

export function admissionCases() {
  const cases = ['empty-available','empty-full','waiting-available','waiting-full','missing-capacity']
    .map(file => {
      const [{event,expect}] = read(file+'.alula.test.json').steps
      return {input:event.input,expect:{journal:[],...expect}}
    })
  const {input,expect} = cases[2]
  const short = structuredClone(input)
  delete short.capacity.fields
  cases.push({input:short,expect})
  function refused(input,field,reason) {
    cases.push({input,expect:{state:'Choose',outcome:'refusal:NoResult',open:[],sent:[],
      journal:[{code:'input_rejected',params:{reason,field}}]}})
  }
  refused({},'backlog','missing')
  refused({backlog:false},'backlog','type')
  refused({backlog:cases[0].input.backlog,capacity:null},'capacity','type')
  for (const field of ['backlog','capacity']) {
    const value = input[field]
    const missing = {...input}
    delete missing[field]
    if(field==='backlog') refused(missing,field,'missing')
    for (const wrong of [false,null,0,value.name,{},[],{...value,name:'Wrong'},
      {...value,$variant:'Plan'},{...value,fields:{x:true}},{...value,x:true}])
      refused({...input,[field]:wrong},field,'type')
  }
  return cases
}
