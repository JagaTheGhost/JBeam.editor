import { describe, it, expect } from 'vitest';
import {
  extractNodeBaseName,
  sanitizeNodeBaseName,
  resolveNextNodeId,
  detectCursorNodeContext,
  extractNodeCommentSections
} from '../src/features/jbeam/nodePlacementUtils.js';
import { addNodeLossless } from '../src/features/jbeam/astUpdater.js';

describe('Smart Node Placement, Naming & Cursor Context', () => {
  it('avoids adding a number when a custom base name has no existing count', () => {
    const existing = new Set(['n1', 'n2']);
    expect(
      resolveNextNodeId({ baseName: 'rail', existingNodeIds: existing, isSymmetric: false })
    ).toBe('rail');

    existing.add('rail');
    expect(
      resolveNextNodeId({ baseName: 'rail', existingNodeIds: existing, isSymmetric: false })
    ).toBe('rail1');

    existing.add('rail1');
    expect(
      resolveNextNodeId({ baseName: 'rail', existingNodeIds: existing, isSymmetric: false })
    ).toBe('rail2');
  });

  it('handles bidirectional mirror edge cases without skipping counts', () => {
    // Case A: n3l/n3r exist -> mirror OFF -> places n3 (no increment) -> next places n4
    const afterMirror = new Set(['n1', 'n2', 'n3l', 'n3r']);
    expect(
      resolveNextNodeId({ baseName: 'n', existingNodeIds: afterMirror, isSymmetric: false })
    ).toBe('n3');

    afterMirror.add('n3');
    expect(
      resolveNextNodeId({ baseName: 'n', existingNodeIds: afterMirror, isSymmetric: false })
    ).toBe('n4');

    // Case B: n3 exists -> mirror ON -> places n3r/n3l (no increment) -> next places n4r/n4l
    const afterSingle = new Set(['n1', 'n2', 'n3']);
    expect(
      resolveNextNodeId({
        baseName: 'n',
        existingNodeIds: afterSingle,
        isSymmetric: true,
        xCoord: -0.5
      })
    ).toBe('n3r');

    afterSingle.add('n3r');
    afterSingle.add('n3l');
    expect(
      resolveNextNodeId({
        baseName: 'n',
        existingNodeIds: afterSingle,
        isSymmetric: true,
        xCoord: 0.5
      })
    ).toBe('n4l');
  });

  it('extracts base prefixes from vanilla BeamNG node IDs and enforces uppercase L/R in base names', () => {
    expect(extractNodeBaseName('r4rr')).toBe('r');
    expect(extractNodeBaseName('q9l')).toBe('q');
    expect(extractNodeBaseName('em1r')).toBe('em');
    expect(extractNodeBaseName('n12')).toBe('n');
    expect(extractNodeBaseName('fl')).toBe('f');
    expect(extractNodeBaseName('fr')).toBe('f');
    expect(extractNodeBaseName('f3l')).toBe('f');
    expect(extractNodeBaseName('f3r')).toBe('f');
    expect(extractNodeBaseName('f3')).toBe('f');
    expect(extractNodeBaseName('fffflr')).toBe('ffff');
    expect(extractNodeBaseName('fL1r')).toBe('fL');
    expect(sanitizeNodeBaseName('flr')).toBe('fLR');
    expect(sanitizeNodeBaseName('rail')).toBe('RaiL');
  });

  it('detects active group, naming prefix, and insertion line at cursor inside nodes', () => {
    const jbeam = `{
  "bastion_body": {
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      //rear end
      {"group": "bastion_rear"},
      ["r4rr", -0.75, 2.1, 0.55],
      ["r4ll", 0.75, 2.1, 0.55]
    ],
    "beams": [
      ["id1:", "id2:"],
      ["r4rr", "r4ll"]
    ]
  }
}`;
    // Line 7 (1-based) is ["r4rr", -0.75, 2.1, 0.55],
    const ctxInside = detectCursorNodeContext(jbeam, 7, 'bastion_body');
    expect(ctxInside.inNodesSection).toBe(true);
    expect(ctxInside.partName).toBe('bastion_body');
    expect(ctxInside.activeGroup).toBe('bastion_rear');
    expect(ctxInside.activeGroupLine).toBe(6);
    expect(ctxInside.activeComment).toBe('rear end');
    expect(ctxInside.activeCommentLine).toBe(5);
    expect(ctxInside.detectedBaseName).toBe('r');
    expect(ctxInside.insertAfterLine).toBe(6);

    // Line 12 is inside beams -> inNodesSection should be false
    const ctxOutside = detectCursorNodeContext(jbeam, 12, 'bastion_body');
    expect(ctxOutside.inNodesSection).toBe(false);

    // {"group": ""} resets activeGroup and activeGroupLine
    const jbeamWithReset = `{
  "body": {
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"group": "body_shell"},
      ["b1", 0.5, 1.0, 0.5],
      {"group": ""},
      ["orphan", 0.0, 0.0, 0.0]
    ]
  }
}`;
    const ctxAfterReset = detectCursorNodeContext(jbeamWithReset, 8, 'body');
    expect(ctxAfterReset.inNodesSection).toBe(true);
    expect(ctxAfterReset.activeGroup).toBe('');
    expect(ctxAfterReset.activeGroupLine).toBeNull();
  });

  it('inserts node with optional comment and group at cursor line losslessly', () => {
    const jbeam = `{
  "bastion_body": {
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"group": "bastion_front"},
      ["f1r", -0.6, -1.8, 0.4],
      {"group": "bastion_rear"},
      ["r1r", -0.6, 2.0, 0.4]
    ]
  }
}`;
    // Insert after line 6 (0-based 5, which is ["f1r", ...]) with same group -> should not duplicate group
    const resSameGroup = addNodeLossless(
      jbeam,
      'bastion_body',
      {
        id: 'f2r',
        pos: [-0.6, -1.9, 0.4],
        comment: 'bumper corner',
        group: 'bastion_front',
        insertAfterLine: 5
      },
      true
    );
    expect(resSameGroup.error).toBeNull();
    expect(resSameGroup.updatedText).toContain('// bumper corner\n');
    expect(resSameGroup.updatedText).toContain('["f2r", -0.6, -1.9, 0.4],');
    expect(resSameGroup.updatedText).toContain('["f2l", 0.6, -1.9, 0.4],');
    // Should only have one {"group": "bastion_front"}
    expect(resSameGroup.updatedText.match(/bastion_front/g)?.length).toBe(1);
    // Placing another node with the same comment under the same block should NOT duplicate // bumper corner
    const resSecondSameComment = addNodeLossless(
      resSameGroup.updatedText,
      'bastion_body',
      {
        id: 'f3r',
        pos: [-0.6, -2.0, 0.4],
        comment: 'bumper corner',
        group: 'bastion_front',
        insertAfterLine: resSameGroup.insertedEndLine
      },
      true
    );
    expect(resSecondSameComment.error).toBeNull();
    expect(resSecondSameComment.updatedText.match(/\/\/ bumper corner/g)?.length).toBe(1);

    // Changing group under the same comment section should emit the new group WITHOUT repeating // bumper corner
    const resNewGroupSameComment = addNodeLossless(
      resSecondSameComment.updatedText,
      'bastion_body',
      {
        id: 'f4r',
        pos: [-0.6, -2.1, 0.4],
        comment: 'bumper corner',
        group: 'bastion_bumper_sub',
        insertAfterLine: resSecondSameComment.insertedEndLine
      },
      true
    );
    expect(resNewGroupSameComment.error).toBeNull();
    expect(resNewGroupSameComment.updatedText).toContain('{"group":"bastion_bumper_sub"},');
    expect(resNewGroupSameComment.updatedText.match(/\/\/ bumper corner/g)?.length).toBe(1);

    // Insert with a new group
    const resNewGroup = addNodeLossless(
      jbeam,
      'bastion_body',
      {
        id: 's1',
        pos: [0, 0.5, 0.3],
        group: 'bastion_sill'
      },
      false
    );
    expect(resNewGroup.error).toBeNull();
    expect(resNewGroup.updatedText).toContain('{"group":"bastion_sill"},');
    expect(resNewGroup.updatedText).toContain('["s1", 0, 0.5, 0.3],');
  });

  it('extracts comment sections with multiple base prefixes per section', () => {
    const jbeam = `{
  "body": {
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"group": "body_main"},
      // floor
      ["f1", 0.0, 0.0, 0.2],
      ["floo1r", -0.4, 0.2, 0.2],
      ["uf1", 0.0, 0.4, 0.15],
      // roof
      ["r1r", -0.4, 0.6, 1.2]
    ]
  }
}`;
    const sections = extractNodeCommentSections(jbeam, 'body');
    expect(sections.length).toBe(2);
    expect(sections[0].comment).toBe('floor');
    expect(sections[0].group).toBe('body_main');
    expect(sections[0].baseNames).toEqual(['f', 'floo', 'uf']);
    expect(sections[0].lastLine).toBe(8);
    expect(sections[1].comment).toBe('roof');
    expect(sections[1].baseNames).toEqual(['r']);
    expect(sections[1].lastLine).toBe(10);
  });
});
