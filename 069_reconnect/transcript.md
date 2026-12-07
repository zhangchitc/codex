<!-- 文字稿：以剪映导出的字幕（视频里实际说的）为准，口播稿补标点、核对写法，tools/transcript.py 出草稿后人工通读。
     每段开头的 [分:秒] 是这段在视频里开始的时间，视频页按它把段落分进各章节。 -->

[0:00] 你的Codex在回答之前，有没有显示过正在重连Reconnecting，一次、两次，一直到5次？即使最后能恢复正常开始使用，但是每次开启对话都需要等待这个重连，真是很烦人。其实这个问题并不是因为你的网络不稳定，或者服务器太忙了，而是Codex的最新版本启用了WebSocket连接。这期视频教你如何修复这个问题。

[0:21] 先把Codex请求背后的链路讲清楚。你在Codex里发一句话，然后Codex会把上下文通过Responses API发到OpenAI的后端。但是同一套API，底层可以走两种传输方式。一种是普通的HTTPS，每次请求通过HTTP POST发出去，然后服务器用SSE一点一点把响应发回来，Claude Code也是用的这种方式。

[0:44] 然后OpenAI在4月底的时候引入了WebSocket，你可以理解成长连接。连接建立好之后，客户端和服务器可以在同一条连接上持续地交换数据，对于agent这种多轮、流式、交互很频繁的场景很实用。具体的技术细节大家可以读一读他们的工程博客。所以新版本的WebSocket就是我们今天问题的关键。

[1:07] 理解了这个，解决方案就很自然了。我们让Codex不要尝试WebSocket连接了，直接走HTTPS就好了。

[1:14] 我们直接看Codex源代码的这段逻辑。在codex-rs这个repo里面，打开core/src/client.rs这个文件，然后这里面有一个stream函数。这个函数就是决定每次请求用什么传输方式的地方。

[1:27] 可以看到这段注释，大意是：这个方法会在provider支持的时候优先使用WebSocket传输；否则就fallback到HTTP API。

[1:40] 我们来看一下provider支持是什么意思。stream函数会先看当前provider的配置信息里这个wire_api字段，如果它的值等于WireApi::Responses，那么它会调用这个responses_websocket_enabled函数。

[1:56] 如果这个判断返回false，那么Codex就会来到下面的这个stream_responses_api，也就是普通的HTTPS的传输路径。

[2:05] 那么，上面这个responses_websocket_enabled()函数是怎么判断的呢？我们跟进去，这个函数只有两个条件：

[2:16] 第一个就是，如果provider的配置信息里这个supports_websockets字段等于false，那么就直接返回false；第二个，如果session里WebSocket已经被禁用了，那也返回false。其实也就是当一开始我们重连5次失败以后，Codex就会强制把这个session的disable_websockets的这个flag设置成true，那么也就是返回false了。

[2:41] 到这里其实关键逻辑就已经很清楚了，stream函数进来以后，第一项检查这个provider info里面wire_api字段是不是等于responses，是的话再检查responses_websocket_enabled()函数，而这个函数说到底其实就是由这个provider info里面这个supports_websockets字段控制的。如果把它设置成false，那么这个函数就直接会返回false，直接走HTTPS传输，否则就走WebSocket。

[3:11] OK，代码逻辑搞清楚以后，那么怎么解决就很清楚了，只需要修改配置即可。在~/.codex/config.toml里面加上这一段就可以了。

[3:19] 我们设置model_provider = "openai_http"，意思是配置一个以HTTP方式连接OpenAI模型的provider。下面这一整段，就是给这个provider填信息，也就是源代码里那个provider.info()读到的那组信息。

[3:34] 然后这里设置wire_api = "responses"，对应刚才stream函数里第一层判断，关键是这个supports_websockets = false，它让之前那个responses_websocket_enabled()函数直接返回false，然后进入HTTPS传输的逻辑。

[3:48] 然后这里requires_openai_auth = true，意思就是我们仍然需要使用OpenAI的API，所以这里打开了它的登录验证。

[3:58] 所以总结一下，这个解决方法的本质是禁用WebSocket。我个人使用这个方法的原因，是因为做Codex工作原理的这个系列视频，HTTPS连接方式能让我更好地看到每次对话上下文的改变。如果使用WebSocket的方式的话，服务器就变成有状态的了，需要保存session的所有历史，所以Codex每次对话只会发送上下文中新增的部分，而看不到完整的对话历史了。第二个原因的话，是国内大模型厂商适配Codex基本也只是提供了HTTPS的API，甚至大部分目前只适配到了这个Chat Completions的API，连Responses API都还没适配，就更不用提这个WebSocket了。所以HTTPS API是更普遍的传输标准，而且更易于分析，尽管WebSocket的实时性更好，但是从我自己的体验来说，体感差别不大。
