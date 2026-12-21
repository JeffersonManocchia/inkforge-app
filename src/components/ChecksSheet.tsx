/** 正文检查弹层：分段切换「错字 · 人物纠错」与「敏感词检测」。 */
import React, { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { spacing } from '../theme'
import { Segmented } from '../ui'
import { Sheet } from './Sheet'
import { ProofPanel } from './ProofreadSheet'
import { SensitivePanel } from './SensitiveSheet'

export function ChecksSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<'proof' | 'sensitive'>('proof')

  useEffect(() => {
    if (visible) setTab('proof')
  }, [visible])

  return (
    <Sheet visible={visible} title="正文检查" onClose={onClose}>
      {visible ? (
        <>
          <Segmented
            options={[
              { value: 'proof', label: '错字 · 人物纠错' },
              { value: 'sensitive', label: '敏感词检测' },
            ]}
            value={tab}
            onChange={setTab}
          />
          <View style={styles.body}>
            {tab === 'proof' ? <ProofPanel active /> : <SensitivePanel active />}
          </View>
        </>
      ) : null}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  body: { marginTop: spacing.md },
})
