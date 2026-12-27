// A consumer must own its requirements independently of the compiled tree.
// This consumer reads explain().end, so the state names are part of its API.
export function admissionInterface(version = '0.36') {
  return {
    profile:'alula/decision/1',machine:'Admission',revision:1,alula_version:version,
    input:{fields:[{name:'capacity',type:'Capacity'},{name:'backlog',type:'Backlog'}]},
    types:{variants:[
      {name:'Plan',cases:[{name:'Reserve'},{name:'Defer'},{name:'Idle'}]},
      {name:'Capacity',cases:[{name:'Available'},{name:'Full'}]},
      {name:'Backlog',cases:[{name:'Waiting'},{name:'Empty'}]}
    ]},
    initial:'Choose',
    states:[
      {name:'Choose',kind:'fork'},{name:'TryReserve',kind:'end'},
      {name:'NoSlot',kind:'end'},{name:'NoWork',kind:'end'}
    ],
    ends:{result:'Plan'}
  }
}
