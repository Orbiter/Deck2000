'use strict';

// One explicit, replaceable recording per personal design. Rebuild nets on
// replay and never accept executable code or memory images from the VFS.
const DeckRecording = (() => {
  function validate(project,id) {
    if (project?.version!==1 || project.kind!=='simulation' || !Number.isFinite(project.saved))
      throw Error('Invalid simulation recording.');
    DeckExperiment.validate(project,id);
  }
  function open(vfs,id) {
    const store=DeckFiles.simulation(vfs,id,'project',{
      empty:()=>null,validate:project=>validate(project,id),unavailable:'Recording storage unavailable.'
    });
    async function save({snapshot,run}) {
      const project = {version:1,kind:'simulation',saved:Date.now(),snapshot,run};
      await store.save(project);
      return project;
    }
    return {read:store.read,save};
  }
  return {open,validate};
})();
