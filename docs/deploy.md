# 部署

线上只有一个容器，同时提供页面和接口，另有 PostgreSQL。前端的反向代理负责 HTTPS。

## 更新

```bash
pnpm run deploy           # 发布最近一次提交
pnpm run deploy --seed    # 同时写入 data/ 中的词典和题库，已删除的题目不再出现
```

`scripts/deploy.sh` 在本机完成检查、构建和浏览器测试，将成品传到服务器并制作镜像，备份数据库（保留最近 5 份），然后切换版本。新版本在 60 秒内未能启动时，自动换回上一个版本。切换期间有两三秒无法访问。题库在切换之前写入，上一个版本也能使用；换回上一个版本时，题库不会恢复。

服务器地址和目录写在本机的 `.env` 中：`DEPLOY_HOST`、`DEPLOY_DIR`。

## 首次部署

1. 创建数据库及其用户。
2. 在服务器上创建目录，按照 [`deploy/env.example`](../deploy/env.example) 填写 `.env`，权限设为 600。
3. 按照 [`deploy/nginx.conf`](../deploy/nginx.conf) 配置反向代理。`X-Real-IP` 必须由反向代理写入，登录限流以该地址为准。
4. 运行 `pnpm run deploy --seed`。

## 查看用量

```bash
docker exec wordtower node scripts/stats.ts   # 在服务器上运行：最近七天的人数、答题数、模型花费和新用户留存，以及报错的题目、评分较低的题目和用户反馈
```

用量限制都在 `shared/limits.ts`：未注册用户可以作答的题数，注册用户每天可以作答的题数和批改的翻译句数。模型每天的花费上限由服务器 `.env` 中的 `MODEL_CREDITS_A_DAY` 决定，用完后当天不再出翻译题，其他题型不受影响。

## 处理用户账号

重置密码、更换不当的用户名和注销账号都在服务器上处理（记得密码的用户可以在“我的”页面自行修改密码和用户名）。用户留言显示在 `scripts/stats.ts` 输出的最后。重置密码之前必须核实身份：对方提供的词库名称、最高层数应与下面第一条命令的结果一致。

```bash
docker exec wordtower node scripts/person.ts 小明                  # 查看用户信息
docker exec wordtower node scripts/person.ts 小明 password         # 重置密码，并将新密码告知对方
docker exec wordtower node scripts/person.ts 小明 rename 小明同学
docker exec wordtower node scripts/person.ts 小明 delete 小明      # 删除账号和全部记录，无法恢复
```

## 故障处理

```bash
docker logs --tail 100 wordtower                  # 日志，每行一个 JSON；“In a browser” 为用户浏览器中的报错
docker compose --env-file .version up -d          # 在部署目录中，按 .version 中的版本重新启动
```

换回上一个版本：将 `.version` 改为 `docker images wordtower` 中的另一个版本，再执行上面的第二条命令。
