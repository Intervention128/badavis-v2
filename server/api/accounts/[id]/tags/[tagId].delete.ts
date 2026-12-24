import { defineHandler } from 'nuxt/server'
import { deleteTag } from '../../../../tags/store'
import { useUserTx } from '../../../../utils/db'
import { requireAccountId, requireTagId } from '../../../../utils/params'

// Deletes a tag. The transactions themselves stay.
export default defineHandler(async (event) => {
  const accountId = requireAccountId(event)
  const tagId = requireTagId(event)
  await useUserTx(event, tx => deleteTag(tx, accountId, tagId))
  return { id: tagId }
})
