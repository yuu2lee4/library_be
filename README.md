## 关于本项目
该项目是一个书架借阅管理系统(鲲鹏)，它分为后台管理系统和书籍借阅系统。后台管理系统可管理书籍的分类、录入(可通过isbn自动获取书籍信息)、和借出记录。书籍借阅系统可进行用户注册(公司里可用ldap)、书籍展示、书籍借阅归还。

项目运行指南：  
1、安装 Node.js >= 20.11.0，安装完后可在命令行输入 `node -v` 查看版本，以便确认安装成功  
2、安装 pnpm（`corepack enable` 或 `npm install -g pnpm`）  
3、安装 MongoDB，建立一个名为 `library` 的数据库并运行  
4、clone 本项目，进入项目根目录输入 `pnpm install` 安装依赖  
5、复制 `config/default.json.example` 为 `config/default.json`，按需配置数据库、session keys、邮箱、LDAP、AI 等信息
```json
{
    "mail": {
        "host": "smtp.126.com",
        "port": 465,
        "secure": true,
        "auth": {
            "user": "username@126.com", 
            "pass": "password"
        }
    } 
}
```
8、增加书籍时可通过ISBN从Open Library(需翻墙)获取书籍信息。

9、如果使用ldap，需要配置config/default.json里的ldap
```json
{
    "ldap": {
        "server": "ldap://ldapservice.domain.com",
        "baseDn": "CN=Admin,CN=Users,DC=test,DC=com",
        "bindPassword": "password123",
        "searchDn": "OU=UserContainer,DC=test,DC=com",
        "searchStandard": "mail"
    }
}
```
- `server` LDAP 服务器地址，前面需要加上 ldap:// 前缀，也可以是 - ldaps:// 表示是通过 SSL 连接;
- `baseDn` LDAP 服务器的登录用户名，必须是从根结点到用户节点的全路径;
- `bindPassword` 登录该 LDAP 服务器的密码;
- `searchDn` 查询用户数据的路径，类似数据库中的一张表的地址，注意这里也必须是全路径;
- `searchStandard` 查询条件，这里是 mail 表示查询用户信息是通过邮箱信息来查询的。注意，该字段信息与LDAP数据库存储数据的字段相对应，如果如果存储用户邮箱信息的字段是 email, 这里就需要修改成 email.

6、配置完后输入 `pnpm dev`（开发热重载）或 `pnpm start` 启动后端；运行 `pnpm lint`（Oxlint）与 `pnpm test` 进行检查和测试  
7、启动前端[vue3版本](https://github.com/yuu2lee4/library_fe)或[react版本](https://github.com/yuu2lee4/library_react)

目录结构:
````
    ROOT/
    |-- app.js             入口文件
    |-- config             配置文件
    |-- upload             上传文件存放目录
    |-- utils              工具方法
    |-- controllers        控制器，定义了操作数据库集合的各种方法
    |-- routers/routers.js 后端路由，提供接口供前端调用获取数据
    `-- models             数据库模型
````

特别注意  
如果安装依赖c++的包，需要node-gyp编译，nodejs安装的时候就自带了node-gyp，然后还需要安装python和c++编译器：
- Linux：GCC
- Mac：Command Line Tools或Xcode
- Windows需要注意的是，你需要自己全局安装node-gyp: npm install -g node-gyp,然后安装下面文档里写的Windows-Build-Tools

https://github.com/nodejs/node-gyp