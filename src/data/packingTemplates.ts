// Scenario-based packing templates. A stable, offline "activity → items" rule
// table (inspired by nbossard/packlist and TREK's seed templates) that works
// with no AI configured, and doubles as a sane fallback / few-shot for the AI
// packing list. Pure data, no native deps, OTA-friendly.

export type PackingTemplateGroup = {
  category: string;
  items: string[];
};

export type PackingTemplate = {
  id: string;
  name: string;
  emoji: string;
  groups: PackingTemplateGroup[];
};

export const packingTemplates: PackingTemplate[] = [
  {
    id: 'beach',
    name: '海边度假',
    emoji: '🏖️',
    groups: [
      { category: '衣物', items: ['泳衣', '沙滩裤', '拖鞋', '速干毛巾', '遮阳帽'] },
      { category: '洗漱护理', items: ['高倍防晒霜', '晒后修复', '墨镜'] },
      { category: '其他', items: ['防水手机袋', '浮潜面镜', '沙滩包'] },
    ],
  },
  {
    id: 'ski',
    name: '滑雪',
    emoji: '🎿',
    groups: [
      { category: '衣物', items: ['滑雪服', '保暖内衣', '滑雪手套', '厚袜子', '雪帽'] },
      { category: '洗漱护理', items: ['雪镜', '防晒霜', '护唇膏'] },
      { category: '其他', items: ['暖宝宝', '护脸面罩', '护具'] },
    ],
  },
  {
    id: 'hiking',
    name: '徒步登山',
    emoji: '🥾',
    groups: [
      { category: '衣物', items: ['登山鞋', '速干衣', '冲锋衣', '登山袜'] },
      { category: '电子设备', items: ['头灯', '充电宝'] },
      { category: '药品', items: ['创可贴', '肌肉膏', '防蚊液'] },
      { category: '其他', items: ['登山杖', '水壶', '能量棒', '雨衣'] },
    ],
  },
  {
    id: 'city',
    name: '城市观光',
    emoji: '🏙️',
    groups: [
      { category: '衣物', items: ['舒适步行鞋', '换洗衣物', '薄外套'] },
      { category: '电子设备', items: ['充电宝', '充电线', '转换插头'] },
      { category: '其他', items: ['双肩包', '雨伞', '零钱包'] },
    ],
  },
  {
    id: 'business',
    name: '商务出差',
    emoji: '💼',
    groups: [
      { category: '衣物', items: ['正装', '衬衫', '皮鞋', '领带'] },
      { category: '电子设备', items: ['笔记本电脑', '电脑充电器', '名片'] },
      { category: '证件财务', items: ['工牌', '发票夹'] },
      { category: '洗漱护理', items: ['便携剃须刀', '熨烫喷雾'] },
    ],
  },
  {
    id: 'family',
    name: '亲子出行',
    emoji: '👨‍👩‍👧',
    groups: [
      { category: '衣物', items: ['儿童换洗衣物', '备用鞋', '围兜'] },
      { category: '药品', items: ['儿童退烧药', '创可贴', '体温计'] },
      { category: '其他', items: ['湿纸巾', '零食', '折叠推车', '玩具'] },
    ],
  },
  {
    id: 'photography',
    name: '摄影创作',
    emoji: '📷',
    groups: [
      { category: '电子设备', items: ['相机机身', '镜头', '备用电池', '存储卡', '三脚架'] },
      { category: '其他', items: ['清洁布', '相机包', '滤镜', '读卡器'] },
    ],
  },
  {
    id: 'rainy',
    name: '雨季 / 多雨',
    emoji: '🌧️',
    groups: [
      { category: '衣物', items: ['雨衣', '防水鞋', '速干裤', '备用袜子'] },
      { category: '其他', items: ['折叠伞', '防水袋', '防潮收纳袋'] },
    ],
  },
  {
    id: 'longflight',
    name: '长途飞行',
    emoji: '✈️',
    groups: [
      { category: '证件财务', items: ['护照', '登机牌', '签证'] },
      { category: '电子设备', items: ['降噪耳机', '充电宝', '转换插头'] },
      { category: '其他', items: ['颈枕', '眼罩', '耳塞', '保湿喷雾', '拖鞋'] },
    ],
  },
  {
    id: 'camping',
    name: '露营',
    emoji: '🏕️',
    groups: [
      { category: '衣物', items: ['保暖衣物', '防潮外套', '备用鞋'] },
      { category: '电子设备', items: ['营地灯', '大容量充电宝'] },
      { category: '其他', items: ['帐篷', '睡袋', '防潮垫', '折叠桌椅', '炊具', '垃圾袋'] },
    ],
  },
];

// Merge the selected templates into one deduped list of grouped items: same
// category folded together, identical item names (case-insensitive) collapsed,
// original order preserved.
export function mergePackingTemplates(templateIds: string[]): PackingTemplateGroup[] {
  const selected = packingTemplates.filter((template) => templateIds.includes(template.id));
  const order: string[] = [];
  const byCategory = new Map<string, { items: string[]; seen: Set<string> }>();

  for (const template of selected) {
    for (const group of template.groups) {
      let bucket = byCategory.get(group.category);

      if (!bucket) {
        bucket = { items: [], seen: new Set<string>() };
        byCategory.set(group.category, bucket);
        order.push(group.category);
      }

      for (const item of group.items) {
        const key = item.trim().toLowerCase();

        if (key && !bucket.seen.has(key)) {
          bucket.seen.add(key);
          bucket.items.push(item.trim());
        }
      }
    }
  }

  return order.map((category) => ({ category, items: byCategory.get(category)?.items ?? [] }));
}
